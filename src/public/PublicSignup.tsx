import { Pick } from '../shared/Pick';
import { LineBox } from '../shared/LineBox';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { FORMS_PATH } from '../shared/formLink';
import { formKindOf } from '../shared/formKind';
import { formKindLabel } from './formKindLabel';
import { NotesText } from './components/NotesText';
import { useParams, Link } from 'react-router';
import { ClipboardSignature, FileText, CalendarClock, Check, Search, Paperclip, UserRound } from 'lucide-react';
import { app, db } from '../director/firebase';
import { useSignupForms, submitSignupResponse, useSignupSlotBookings } from '../director/hooks/useSignups';
import { useEnsembles } from '../director/hooks/useEnsembles';
import { useMinuteTick } from '../director/hooks/useAnnouncements';
import { useStudentsPublic } from './hooks/usePublicRoster';
import { BackLink } from './components/BackLink';
import { EmptyState } from './components/PageHeader';
import { todayStr, toDateStr, ensembleDisplayName } from '../director/utils';
import { sortStudents } from '../director/scoreOrder';
import { fmtLongDateInline } from '../shared/dates';
import { t, useLang } from '../shared/i18n';
import { primaryStudent } from '../shared/identity';
import { INSTRUMENT_FAMILY_LABEL } from '../shared/instrumentFamily';
import { audienceLabel, eligibleForSignupPicker, signupClosedReason, signupIsPublished } from '../shared/signupEligibility';
import {
  slotClaimsForAnswers, takenSlotIndices, slotHeldByStudent,
  SignupSlotTakenError, SignupSlotGradeError, assertClaimsMatchGrade,
  gradesMatchSlot, slotBlockedReason, slotGradeAllows,
} from '../shared/signupSlots';
import { resolveBookedSlots, slotCalendarEvent } from '../shared/signupBooking';
import { AddToCalendarButton } from './components/AddToCalendar';
import { useHoneypot } from './components/Honeypot';
import { getReceipt, saveReceipt } from './signupReceipt';
import { PUBLIC_STUDENT_INFO } from './publicStudentInfo';
import { ORG } from '../org';

declare const __ORG_PERSONNEL__: boolean;
/** A personnel org has no grades or guardians: nothing asks for either. */
const ADULT = __ORG_PERSONNEL__;
import type { Attachment, SignPdfQuestion, SignupForm, SignupQuestion, SignupSlotBooking, Student } from '../director/types';
import type { PdfMark } from '../shared/pdfStamp';
import './signup.css';
import { linkAttrs } from '../shared/richTextParse';
import { GrowTextarea } from '../shared/GrowTextarea';
import { EmailText } from '../shared/EmailText';

/**
 * The student side of a sign-up (#signups): "I want to do this — here's my
 * name and my grade", then whatever paperwork the director attached, signed
 * in the same sitting. Create-only public write, shape-enforced in
 * firestore.rules exactly like the planned-absence and contact forms.
 *
 * Deliberately one page and one Send: the whole point of the feature is to
 * replace collect-names → email-the-file → chase-the-file with a single
 * thing a student can finish on a phone between classes.
 */

const GRADE_OPTIONS = ['9th', '10th', '11th', '12th'];

// pdf.js and pdf-lib are big, and only a sign-the-PDF form needs them
// (#sign-pdf) — loaded on that page and nowhere else.
const PdfSigner = lazy(() => import('./components/PdfSigner'));

/** Answers ride to Firestore as one bounded JSON string (see SignupResponse).
 *  Anything past the rules ceiling would be rejected, so trim to fit here and
 *  tell the student, rather than failing the whole send at the last step. */
const ANSWERS_MAX = 4000;
const ANSWER_MAX = 600;

function questionsFor(form: SignupForm): SignupQuestion[] {
  return Array.isArray(form.questions) ? form.questions : [];
}

export function PublicSignup() {
  useLang();
  const { id = '' } = useParams();
  const now = useMinuteTick();
  const today = todayStr();
  const { forms, loading: formsLoading } = useSignupForms();
  const { students, loading: studentsLoading } = useStudentsPublic();
  const { ensembles } = useEnsembles();

  const form = forms.find(f => f.id === id);
  const questions = useMemo(() => (form ? questionsFor(form) : []), [form]);
  const { bookings: slotBookings } = useSignupSlotBookings(id);
  const takenSlots = useMemo(() => takenSlotIndices(slotBookings), [slotBookings]);

  const eligible = useMemo(() => {
    if (!form) return [];
    return sortStudents(
      students.filter(s => eligibleForSignupPicker(s, form)),
      'lastName',
    );
  }, [students, form]);

  // Pre-pick the student this device already identified as, when they're on
  // the list — most students never touch the name picker at all. This is
  // DERIVED, not a useState initializer: on the first render the roster is
  // still loading, so `eligible` is empty and an initializer would latch null
  // and never recover. `undefined` = hasn't chosen, `null` = tapped "Not you?".
  const saved = primaryStudent();
  const savedEligible = saved && eligible.some(s => s.id === saved.id) ? saved.id : null;

  const [pickedId, setPickedId] = useState<string | null | undefined>(undefined);
  const studentId = pickedId !== undefined ? pickedId : savedEligible;
  const [query, setQuery] = useState('');
  const [typedName, setTypedName] = useState('');
  // Hidden decoy — see components/Honeypot.tsx and the note on
  // submitSignupResponse(). It contributes a `website` key ONLY for a bot;
  // a browser autofill of the decoy is discarded there, because rejecting a
  // real student for what their browser did is the worse failure.
  const honeypot = useHoneypot();
  const [gradeTouched, setGradeTouched] = useState(false);
  const [grade, setGrade] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [signature, setSignature] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianSignature, setGuardianSignature] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');
  // The official PDF this sign-up is signed ON (#sign-pdf), the marks the
  // family put on it, and — after Send — their own copy to keep.
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfLoadError, setPdfLoadError] = useState(false);
  const [marks, setMarks] = useState<PdfMark[]>([]);
  const [myCopy, setMyCopy] = useState('');
  // The blanks the Hub fills from questions (`signPdfFields`). The name
  // defaults to the roster's until they type over it (null = untouched).
  const [pdfName, setPdfName] = useState<string | null>(null);
  // Answers that print onto the PDF and are stored nowhere else
  // (`signPdfQuestions` — emergency contacts, medical notes).
  const [pdfAnswers, setPdfAnswers] = useState<Record<string, string>>({});
  const [pdfSchoolId, setPdfSchoolId] = useState('');

  const student = eligible.find(s => s.id === studentId) ?? null;
  // 'open' sign-ups: no roster, no picker — whoever has the link types their
  // own name, because the form IS the intake (new college students, incoming
  // freshmen). Everything below step 1 works off `identityName` / `identified`
  // so the rest of the page has one shape, not two.
  const openMode = form?.audienceMode === 'open';
  const identityName = openMode ? typedName.trim() : (student?.name ?? '');
  const identified = openMode ? identityName.length >= 2 : !!student;
  // The roster's grade is the default; the student confirms or corrects it,
  // which is the whole "and this is the grade I'm in" step. Open sign-ups
  // have no roster grade to default to, and reach people for whom "9th–12th"
  // may not even be the right vocabulary — so there it's typed, and optional.
  const effectiveGrade = gradeTouched ? grade : (student?.grade ?? '');
  const receipt = useMemo(() => getReceipt(id), [id]);

  // The time(s) they just picked, read straight out of the form state rather
  // than out of `slotBookings`: the confirmation screen has to name the time
  // the instant the send succeeds, not one listener round-trip later.
  const pickedSlots = useMemo(
    () => (form ? slotClaimsForAnswers(form, answers) : []).map(c => ({
      label: c.slotLabel,
      event: form ? slotCalendarEvent(form, c.questionId, c.slotIndex) : null,
    })),
    [form, answers],
  );

  // The time(s) they already hold on a RETURN visit. Read from the booking
  // docs, not the local receipt, so a student who comes back on a different
  // phone still sees the slot they took.
  const bookedSlots = useMemo(
    () => (form && studentId
      ? resolveBookedSlots([form], slotBookings.filter(b => b.studentId === studentId))
      : []),
    [form, slotBookings, studentId],
  );

  // Every hook runs above the early returns below — React requires the same
  // hook order on every render, loading or not.
  const answersJson = useMemo(() => {
    const filled: Record<string, string> = {};
    for (const q of questions) {
      const v = (answers[q.id] ?? '').trim();
      if (v) filled[q.id] = v.slice(0, ANSWER_MAX);
    }
    return Object.keys(filled).length ? JSON.stringify(filled) : '';
  }, [answers, questions]);
  const answersTooLong = answersJson.length > ANSWERS_MAX;

  const signUrl = form?.signPdf?.url ?? '';
  useEffect(() => {
    if (!signUrl) return;
    let dead = false;
    fetch(signUrl)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
      .then(b => { if (!dead) setPdfBytes(new Uint8Array(b)); })
      .catch(() => { if (!dead) setPdfLoadError(true); });
    return () => { dead = true; };
  }, [signUrl]);

  // Drop a timeslot pick the moment the confirmed grade no longer allows it
  // (e.g. Ava picked a seniors-only Monday, then her grade shows 10th).
  useEffect(() => {
    if (!effectiveGrade.trim()) return;
    setAnswers(prev => {
      let changed = false;
      const next = { ...prev };
      for (const q of questions) {
        if (q.type !== 'timeslot') continue;
        const ans = (next[q.id] ?? '').trim();
        if (!ans) continue;
        const idx = (q.options ?? []).indexOf(ans);
        if (idx < 0) continue;
        if (!slotGradeAllows(q, idx, effectiveGrade)) {
          next[q.id] = '';
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [effectiveGrade, questions]);

  if (formsLoading || studentsLoading) {
    return <div className="pub-page"><div className="pub-signup-loading">{t('misc.loading')}</div></div>;
  }

  if (!form || !signupIsPublished(form, now)) {
    return (
      <div className="pub-page">
        <BackLink fallback={FORMS_PATH} label={t('nav.signups')} />
        <EmptyState icon={<ClipboardSignature size={30} />}>
          {t('su.unavailable')}
        </EmptyState>
      </div>
    );
  }

  const closedReason = signupClosedReason(form, today, now);
  const docUrl = form.formUrl ?? '';
  const who = __ORG_PERSONNEL__ && form.audienceMode === 'open' ? '' : form.audienceMode === 'students'
    ? t('su.byInvitation')
    : audienceLabel(
      { mode: form.audienceMode, ensembleIds: form.ensembleIds ?? [], families: form.families ?? [], highSchoolOnly: form.highSchoolOnly },
      eid => ensembleDisplayName(ensembles.find(e => e.id === eid)),
      f => INSTRUMENT_FAMILY_LABEL[f],
    );

  const needsSignature = !!form.signatureStatement;
  // An open sign-up has no student doc for the stored file to hang off.
  const signsPdf = !!form.signPdf && !openMode;
  const pdfSigned = marks.some(m => m.kind === 'ink');
  // Questions → blanks on the PDF (#sign-pdf). Each answer prints at every
  // spot the form asks for it, so the name and ID typed once at the top also
  // land in Section III's "child's name" and "Student I.D. No.".
  const pdfFields = signsPdf ? form.signPdfFields ?? [] : [];
  const asksFor = (src: string) => pdfFields.some(f => f.source === src);
  const formName = (pdfName ?? identityName).trim();
  const fieldValue = { studentName: formName, studentId: pdfSchoolId.trim(), grade: effectiveGrade.trim() };
  const pdfQuestions = signsPdf ? form.signPdfQuestions ?? [] : [];
  const answerOf = (qid: string) => (pdfAnswers[qid] ?? '').trim();
  const fieldMarks: PdfMark[] = pdfFields.map((f, i) => ({
    kind: 'text', id: `field-${i}`, page: f.page, x: f.x, y: f.y, size: f.size ?? 9, maxWidth: f.maxWidth,
    text: f.source === 'question' ? answerOf(f.questionId ?? '') : fieldValue[f.source],
  }));
  // The first box, top to bottom, that still needs something: its id and what
  // to say. Required ones answered, at least one of every "oneOf" group (the
  // home / business / cell phone line asks for "at least one"), and a phone
  // number somebody could ring in an emergency.
  const fieldWhy = ((): Why | null => {
    if (asksFor('studentName') && formName.length < 2) return ['su-pdf-name', t('su.why.pdfField', { label: t('su.pdfName') })];
    if (asksFor('studentId') && fieldValue.studentId.length < 3) return ['su-pdf-id', t('su.why.pdfField', { label: t('su.pdfId') })];
    for (const q of pdfQuestions) {
      const v = answerOf(q.id), box = `su-pdfq-${q.id}`;
      if (v && q.type === 'tel' && v.replace(/\D/g, '').length < 7) return [box, t('su.why.pdfPhone', { label: q.label })];
      if (v) continue;
      if (q.required) return [box, t('su.why.pdfField', { label: q.label })];
      if (q.oneOf && !pdfQuestions.some(o => o.oneOf === q.oneOf && answerOf(o.id))) return [box, t('su.why.pdfOnePhone')];
    }
    return null;
  })();
  const needsGuardian = !ADULT && !!form.guardianStatement;
  const missingRequired = questions.some(q => q.required && !(answers[q.id] ?? '').trim());
  const valid = identified
    && (openMode || ADULT || effectiveGrade.trim() !== '')
    && !missingRequired
    && (!needsSignature || signature.trim().length >= 3)
    && (!needsGuardian || (guardianName.trim().length >= 2 && guardianSignature.trim().length >= 3))
    && (!signsPdf || (!!pdfBytes && pdfSigned && !fieldWhy))
    && (!form.collectEmail || /.+@.+\..+/.test(email.trim()))
    // Optional, but if they typed one it has to parse — the rules reject a
    // malformed address and the student would never see why.
    && (guardianEmail.trim() === '' || /.+@.+\..+/.test(guardianEmail.trim()));

  const why = whyNotYet({
    effectiveGrade, gradeRequired: !openMode && !ADULT, missing: questions.find(q => q.required && !(answers[q.id] ?? '').trim()),
    pdfWhy: fieldWhy ?? (signsPdf && pdfBytes && !pdfSigned ? ['su-pdf', t('su.why.pdfSign')] : null),
    needsSignature, signature, needsGuardian, guardianName, guardianSignature, collectEmail: !!form.collectEmail, email, guardianEmail,
  });

  async function submit() {
    if (!db || !identified || !valid || state === 'saving') return;
    if (answersTooLong) {
      setState('error');
      setError(t('su.err.tooLong'));
      return;
    }
    setState('saving'); setError('');
    try {
      // With no internet the uploads and saves below would keep trying for
      // minutes behind "Sending…". Say so now; everything typed stays put.
      if (!navigator.onLine) throw new Error('offline');
      const slotClaims = form ? slotClaimsForAnswers(form, answers) : [];
      if (form) assertClaimsMatchGrade(form, slotClaims, effectiveGrade.trim());
      // The signed PDF goes up FIRST, so a response that says "submitted"
      // always has its form behind it. storage.rules anchors the upload on
      // the sign-up and the student, not on this response.
      let signedPdfPath: string | undefined;
      if (signsPdf && student && pdfBytes) {
        if (!app) throw new Error('Firebase not initialized');
        // Loaded here, not at the top: Storage and pdf-lib stay out of the
        // public bundle for every page that is not sending a signed form.
        const [{ stampPdf, signedPdfPathFor }, { getStorage, ref: storageRef, uploadBytes }] =
          await Promise.all([import('../shared/pdfStamp'), import('firebase/storage')]);
        const signed = await stampPdf(pdfBytes, [...fieldMarks, ...marks],
          `Filled in and signed on the ${ORG.appName} for ${student.name} · ${new Date().toLocaleString()}`);
        signedPdfPath = signedPdfPathFor(id, student.id);
        const storage = getStorage(app);
        storage.maxUploadRetryTime = 30_000; // the SDK's own is ten minutes; an upload under way is never cut
        await uploadBytes(storageRef(storage, signedPdfPath), signed, { contentType: 'application/pdf' });
        setMyCopy(URL.createObjectURL(new Blob([signed as BlobPart], { type: 'application/pdf' })));
      }
      await submitSignupResponse({
        formId: id,
        // Omitted entirely on an open sign-up — there is no roster record to
        // point at, and firestore.rules requires the key to be ABSENT rather
        // than blank (an invented id would fail the students/{id} anchor).
        ...(student ? { studentId: student.id } : {}),
        studentName: identityName.slice(0, 120),
        grade: effectiveGrade.trim().slice(0, 40),
        ...(student?.instrument ? { instrument: student.instrument.slice(0, 60) } : {}),
        ...honeypot.botFields(),
        ...(email.trim() ? { email: email.trim().slice(0, 254) } : {}),
        ...(phone.trim() ? { phone: phone.trim().slice(0, 40) } : {}),
        ...(answersJson ? { answersJson } : {}),
        ...(signature.trim() ? { signature: signature.trim().slice(0, 120) } : {}),
        ...(guardianName.trim() ? { guardianName: guardianName.trim().slice(0, 120) } : {}),
        ...(guardianSignature.trim() ? { guardianSignature: guardianSignature.trim().slice(0, 120) } : {}),
        ...(guardianEmail.trim() ? { guardianEmail: guardianEmail.trim().slice(0, 254) } : {}),
        ...(signedPdfPath ? { signedPdfPath } : {}),
      }, slotClaims);
      saveReceipt(id, {
        studentId: student?.id ?? '',
        studentName: identityName,
        complete: !missingRequired && (!needsSignature || !!signature.trim()) && (!needsGuardian || !!guardianSignature.trim()),
      });
      setState('done');

    } catch (err) {
      setState('error');
      if (err instanceof SignupSlotTakenError) {
        setError(t('su.err.slotTaken', { slot: err.slotLabel }));
      } else if (err instanceof SignupSlotGradeError) {
        setError(t('su.err.slotGrade', { slot: err.slotLabel, reason: err.reason }));
      } else if (form?.audienceMode === 'students' && (err as { code?: string })?.code === 'permission-denied') {
        setError(t('su.err.invite', { email: ORG.contactEmail }));
      } else if ((err as { code?: string })?.code === 'permission-denied') {
        // The write reached Firestore and the rules turned it down, so
        // "check your connection" would send the student off chasing their
        // wifi. Name it for what it is and point at a human — that is what
        // gets the next one of these reported to the right place.
        setError(t('su.err.denied', { email: ORG.contactEmail }));
      } else {
        setError(t('abs.err.send', { email: ORG.contactEmail }));
      }
    }
  }

  if (state === 'done') {
    return (
      <div className="pub-page">
        <div className="pub-signup-done">
          <div className="pub-signup-done-mark"><Check size={30} /></div>
          <h1>{formKindOf(form ?? {}) === 'signup' ? t('su.done.signedUp') : t('su.done.sent')}</h1>
          <p>
            <strong>{identityName}</strong>{effectiveGrade ? ` · ${effectiveGrade}` : ''}{__ORG_PERSONNEL__ ? ': ' : ' — '}{t('su.done.sentTo')}
            {needsSignature && ` ${t('su.done.sigWent')}`}
            {signsPdf && ` ${t('su.done.pdfWent')}`}
          </p>
          {myCopy && (
            <a className="pub-signup-doc" href={myCopy} download={`${form?.title ?? t('su.signedForm')}.pdf`}>
              <FileText size={15} /> {t('su.done.saveCopy')}
            </a>
          )}
          {pickedSlots.length > 0 && (
            <div className="pub-signup-booked">
              <div className="pub-signup-booked-head">
                {pickedSlots.length > 1 ? t('su.yourTimes') : t('su.yourTime')}
              </div>
              {pickedSlots.map(s => (
                <div key={s.label} className="pub-signup-booked-row">
                  <span className="pub-signup-booked-when">
                    <CalendarClock size={15} aria-hidden="true" /> {s.label}
                  </span>
                  {/* Hand-typed slot labels carry no date — offering a
                      calendar button there would save the wrong day. */}
                  {__ORG_PERSONNEL__ ? null : s.event && <AddToCalendarButton event={s.event} />}
                </div>
              ))}
            </div>
          )}
          <p className="pub-muted">
            {email.trim()
              ? t('su.done.nothingElseAt', { email: email.trim() })
              : t('su.done.nothingElse')}
          </p>
          <Link className="pub-signup-send" to="/">{t('abs.done.back')}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="pub-page">
      <BackLink fallback={FORMS_PATH} label={t('nav.signups')} />

      <header className="pub-signup-head">
        <div className="pub-signup-kicker"><ClipboardSignature size={14} /> {formKindLabel(formKindOf(form))}</div>
        <h1>{form.title}</h1>
        <div className="pub-signup-meta">
          {__ORG_PERSONNEL__ && !who ? null : <span>{who}</span>}
          {/* Whose sign-up this is (#signup-appointments). The NAME only —
              staff names are already public here (a conductor's prints on
              every concert program); their sign-in email is not, and lives in
              the staff-only signupOwners doc. */}
          {form.ownerName && <span><UserRound size={13} /> {form.ownerName}</span>}
          {form.deadline && (
            <span className={`pub-signup-due ${form.deadline === today ? 'urgent' : ''}`}>
              <CalendarClock size={13} /> {deadlineLine(form.deadline, today)}
            </span>
          )}
        </div>
        {form.intro && <div className="pub-signup-intro"><NotesText text={form.intro} /></div>}
        {docUrl && (
          <a className="pub-signup-doc" {...linkAttrs(docUrl)}>
            <FileText size={15} /> {t('su.open')}
          </a>
        )}
      </header>

      {/* `state === 'done'` returned above, so this only shows before a send. */}
      {receipt && (
        <div className="pub-signup-receipt">
          <Check size={15} /> {t('su.receipt.sentAs')} <strong>{receipt.studentName}</strong> {t('su.receipt.on')}{' '}
          {fmtLongDateInline(toDateStr(new Date(receipt.at)))}.
          {!closedReason && ` ${t('su.receipt.replaces')}`}
          {bookedSlots.length > 0 && (
            <div className="pub-signup-booked">
              <div className="pub-signup-booked-head">
                {bookedSlots.length > 1 ? t('su.yourTimes') : t('su.yourTime')}
              </div>
              {bookedSlots.map(s => (
                <div key={s.booking.id} className="pub-signup-booked-row">
                  <span className="pub-signup-booked-when">
                    <CalendarClock size={15} aria-hidden="true" /> {s.label}
                  </span>
                  {__ORG_PERSONNEL__ ? null : s.def && (
                    <AddToCalendarButton
                      event={slotCalendarEvent(s.form, s.booking.questionId, s.booking.slotIndex)!}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {closedReason ? (
        <div className="pub-card pub-signup-closed">
          <h2>{t('su.closed.title')}</h2>
          <p>
            {closedReason === 'deadline' && form.deadline
              ? t('su.closed.after', { date: fmtLongDateInline(form.deadline) })
              : t('su.closed.byDirector')}
            {' '}{t('su.closed.emailPre')}{' '}
            <a href={`mailto:${ORG.contactEmail}?subject=${encodeURIComponent(form.title)}`}><EmailText>{ORG.contactEmail}</EmailText></a>.
          </p>
        </div>
      ) : !openMode && !PUBLIC_STUDENT_INFO ? (
        <div className="pub-card">
          <p className="pub-muted">{t('su.unpublished', { email: ORG.contactEmail })}</p>
        </div>
      ) : !openMode && eligible.length === 0 ? (
        <div className="pub-card">
          <p className="pub-muted">{t('su.nobody', { who })}</p>
        </div>
      ) : (
        <>
          {/* ── 1 · who you are ─────────────────────────────── */}
          <div className="pub-signup-step">
            <div className="pub-signup-step-num">1</div>
            <div className="pub-signup-step-title">{t('abs.step.name')}</div>
          </div>
          <div className="pub-card">
            {openMode ? (
              <>
                <label className="pub-absence-label" htmlFor="su-name">{t('su.fullName')}</label>
                <LineBox id="su-name" className="pub-absence-input" maxLength={120}
                  autoComplete="name" autoCapitalize="words" value={typedName}
                  onChange={e => setTypedName(e.target.value)} placeholder={t('su.fullNamePh')} />
                <div className="pub-signup-note">{t('su.openNote')}</div>
                {/* Honeypot: hidden, never tabbed to, invisible to a human. */}
                {honeypot.field}
              </>
            ) : student ? (
              <div className="pub-signup-me">
                <div>
                  <div className="pub-signup-me-name">{student.name}</div>
                  <div className="pub-muted">{[student.instrument, student.grade].filter(Boolean).join(' · ')}</div>
                </div>
                <button className="pub-signup-switch" onClick={() => { setPickedId(null); setQuery(''); }}>
                  {t('abs.notYou')}
                </button>
              </div>
            ) : (
              <>
                <p className="pub-absence-hint" style={{ marginTop: 0 }}>
                  {form.audienceMode === 'students'
                    ? t('su.tapInvite')
                    : t('su.tapName')}
                </p>
                {eligible.length > 8 && (
                  <div className="pub-search" style={{ marginBottom: 10 }}>
                    <Search size={18} />
                    <input
                      className="pub-search-input"
                      placeholder={t('abs.typeName')}
                      value={query}
                      onChange={e => setQuery(e.target.value)}
                    />
                  </div>
                )}
                <div className="pub-signup-names">
                  {matching(eligible, query).map(s => (
                    <button key={s.id} className="pub-signup-name-row" onClick={() => { setPickedId(s.id); setGradeTouched(false); }}>
                      <span className="pub-roster-name">{s.name}</span>
                      <span className="pub-roster-instr">{[s.instrument, s.grade].filter(Boolean).join(' · ')}</span>
                    </button>
                  ))}
                  {matching(eligible, query).length === 0 && (
                    <div className="pub-muted">{t('su.noMatch')}</div>
                  )}
                </div>
              </>
            )}
          </div>

          {identified && (
            <>
              {/* ── 2 · grade + contact ───────────────────────── */}
              <div className="pub-signup-step">
                <div className="pub-signup-step-num">2</div>
                <div className="pub-signup-step-title">
                  {openMode || ADULT ? t('su.step.details') : t('su.step.grade')}
                </div>
              </div>
              <div className="pub-card">
                {!ADULT && (<>
<label className="pub-absence-label" htmlFor="su-grade">
                  {openMode
                    ? <>{t('su.gradeOrYear')} <span className="pub-signup-optional">{t('misc.optional')}</span></>
                    : t('su.gradeIn')}
                </label>
                {openMode ? (
                  <LineBox id="su-grade" className="pub-absence-input" maxLength={40}
                    value={effectiveGrade}
                    onChange={e => { setGradeTouched(true); setGrade(e.target.value); }}
                    placeholder={t('su.gradePh')} />
                ) : (
                  <Pick
                    id="su-grade"
                    className="pub-absence-input"
                    value={effectiveGrade}
                    onChange={e => { setGradeTouched(true); setGrade(e.target.value); }}
                  >
                    <option value="">{t('su.chooseGrade')}</option>
                    {gradeChoices(student?.grade).map(g => <option key={g} value={g}>{g}</option>)}
                  </Pick>
                )}
                {student?.grade && effectiveGrade && effectiveGrade !== student.grade && (
                  <div className="pub-signup-note">
                    {t('su.gradeCorrected', { grade: student.grade })}
                  </div>
                )}
</>)}

                {form.collectEmail && (
                  <>
                    <label className="pub-absence-label" htmlFor="su-email">{t('abs.email')}</label>
                    <LineBox id="su-email" className="pub-absence-input" inputMode="email" spellCheck={false} autoCapitalize="off"
                      autoComplete="email" maxLength={254} value={email}
                      onChange={e => setEmail(e.target.value)} placeholder={t('abs.emailPh')} />
                    <div className="pub-signup-note">{t('su.emailNote')}</div>
                  </>
                )}
                {form.collectPhone && (
                  <>
                    <label className="pub-absence-label" htmlFor="su-phone">{t('su.phone')} <span className="pub-signup-optional">{t('misc.optional')}</span></label>
                    <input id="su-phone" className="pub-absence-input" type="tel" inputMode="tel"
                      autoComplete="tel" maxLength={40} value={phone}
                      onChange={e => setPhone(e.target.value)} placeholder={__ORG_PERSONNEL__ ? '(555) 555-0134' : '(305) 555-0134'} />
                  </>
                )}
              </div>

              {/* ── 3 · the director's questions ───────────────── */}
              {questions.length > 0 && (
                <>
                  <div className="pub-signup-step">
                    <div className="pub-signup-step-num">3</div>
                    <div className="pub-signup-step-title">{t('su.step.form')}</div>
                  </div>
                  <div className="pub-card">
                    {questions.map(q => (
                      <QuestionField
                        key={q.id}
                        question={q}
                        value={answers[q.id] ?? ''}
                        onChange={v => setAnswers(a => ({ ...a, [q.id]: v }))}
                        takenSlots={takenSlots.get(q.id)}
                        studentId={student?.id ?? ''}
                        studentGrade={effectiveGrade}
                        slotBookings={slotBookings}
                      />
                    ))}
                  </div>
                </>
              )}

              {/* ── 3 · the official PDF, filled in on the page (#sign-pdf) ── */}
              {signsPdf && (
                <>
                  <div className="pub-signup-step">
                    <div className="pub-signup-step-num">{questions.length > 0 ? 4 : 3}</div>
                    <div className="pub-signup-step-title">{t('su.step.pdf')}</div>
                  </div>
                  <div className="pub-card">
                    {pdfFields.length > 0 && (
                      <div className="pub-signup-pdf-fields">
                        {asksFor('studentName') && (
                          <>
                            <label className="pub-absence-label" htmlFor="su-pdf-name">{t('su.pdfName')}</label>
                            <LineBox id="su-pdf-name" className="pub-absence-input" maxLength={80}
                              autoCapitalize="words" value={pdfName ?? identityName}
                              onChange={e => setPdfName(e.target.value)} />
                          </>
                        )}
                        {asksFor('studentId') && (
                          <>
                            <label className="pub-absence-label" htmlFor="su-pdf-id">{t('su.pdfId')}</label>
                            <input id="su-pdf-id" className="pub-absence-input" maxLength={20}
                              inputMode="numeric" autoComplete="off" value={pdfSchoolId}
                              onChange={e => setPdfSchoolId(e.target.value)} placeholder={t('su.pdfIdPh')} />
                          </>
                        )}
                        {asksFor('grade') && (
                          <div className="pub-signup-note">{t('su.pdfGrade', { grade: effectiveGrade || '—' })}</div>
                        )}
                        <PdfQuestions questions={pdfQuestions.filter(q => !q.extra)}
                          answers={pdfAnswers} onAnswer={(qid, v) => setPdfAnswers(a => ({ ...a, [qid]: v }))} />
                        {pdfQuestions.some(q => q.extra) && (
                          <details className="pub-signup-pdf-extra">
                            <summary>{t('su.pdfExtra')}</summary>
                            <PdfQuestions questions={pdfQuestions.filter(q => q.extra)}
                              answers={pdfAnswers} onAnswer={(qid, v) => setPdfAnswers(a => ({ ...a, [qid]: v }))} />
                          </details>
                        )}
                        <div className="pub-signup-note">{t('su.pdfNote')}</div>
                      </div>
                    )}
                    {pdfLoadError ? (
                      <div className="pub-absence-error">
                        ⚠ {t('su.pdfLoadErr', { email: ORG.contactEmail })}
                      </div>
                    ) : pdfBytes ? (
                      <Suspense fallback={<div className="pub-signup-loading">{t('su.opening')}</div>}>
                        <div id="su-pdf" tabIndex={-1} style={{ scrollMarginTop: 80 }}><PdfSigner bytes={pdfBytes} marks={marks} onMarks={setMarks} fixed={fieldMarks} /></div>
                      </Suspense>
                    ) : (
                      <div className="pub-signup-loading">{t('su.opening')}</div>
                    )}
                  </div>
                </>
              )}

              {/* ── 4 · signature ──────────────────────────────── */}
              {needsSignature && (
                <>
                  <div className="pub-signup-step">
                    <div className="pub-signup-step-num">{3 + (questions.length > 0 ? 1 : 0) + (signsPdf ? 1 : 0)}</div>
                    <div className="pub-signup-step-title">{t('su.step.sign')}</div>
                  </div>
                  <div className="pub-card">
                    <div className="pub-signup-statement"><NotesText text={form.signatureStatement ?? ''} /></div>
                    <label className="pub-absence-label" htmlFor="su-sign">{t('su.signLabel')}</label>
                    <LineBox id="su-sign" className="pub-absence-input pub-signup-sign" maxLength={120}
                      autoComplete="off" autoCapitalize="words" value={signature}
                      onChange={e => setSignature(e.target.value)} placeholder={identityName} />
                    <div className="pub-signup-note">{t('su.signNote')}</div>

                    {needsGuardian && (
                      <>
                        <div className="pub-signup-divider" />
                        <div className="pub-signup-statement"><NotesText text={form.guardianStatement ?? ''} /></div>
                        <label className="pub-absence-label" htmlFor="su-gname">{t('abs.parentName')}</label>
                        <LineBox id="su-gname" className="pub-absence-input" maxLength={120}
                          autoComplete="name" value={guardianName}
                          onChange={e => setGuardianName(e.target.value)} placeholder={t('su.gNamePh')} />
                        <label className="pub-absence-label" htmlFor="su-gsign">{t('su.gSign')}</label>
                        <LineBox id="su-gsign" className="pub-absence-input pub-signup-sign" maxLength={120}
                          autoComplete="off" autoCapitalize="words" value={guardianSignature}
                          onChange={e => setGuardianSignature(e.target.value)} placeholder={t('su.gSignPh')} />
                        <label className="pub-absence-label" htmlFor="su-gemail">
                          {t('su.gEmail')} <span className="pub-signup-optional">{t('misc.optional')}</span>
                        </label>
                        <LineBox id="su-gemail" className="pub-absence-input" inputMode="email" spellCheck={false} autoCapitalize="off"
                          maxLength={254} value={guardianEmail}
                          onChange={e => setGuardianEmail(e.target.value)} placeholder={t('su.gEmailPh')} />
                      </>
                    )}
                  </div>
                </>
              )}

              {error && <div className="pub-absence-error">⚠ {error}</div>}

              <button className="pub-signup-send" disabled={!valid || state === 'saving'} onClick={submit}>
                {state === 'saving' ? t('vid.sending') : signsPdf ? t('su.sendSigned') : needsSignature ? t('su.signSend') : t('abs.send')}
              </button>
              {/* A tap goes to the box it names: on a phone that is screens away. */}
              {!valid && why && (
                <div className="pub-signup-note pub-signup-why">
                  <button type="button" className="pub-signup-switch" onClick={() => goTo(why[0])}>{why[1]}</button>
                </div>
              )}
              <p className="pub-signup-privacy">
                {t('abs.privacy', { org: ORG.orgShortName })}
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}

// ── helpers ──────────────────────────────────────────────────────────

/** The box that still needs something, and the words that say so. */
type Why = [boxId: string, words: string];

function goTo(boxId: string) {
  const box = document.getElementById(boxId);
  const fold = box?.closest('details');
  if (fold) fold.open = true;
  box?.scrollIntoView({ block: boxId === 'su-pdf' ? 'start' : 'center' });
  box?.focus({ preventScroll: true });
}

/** Questions whose answers print onto the signed PDF (#sign-pdf). */
function PdfQuestions({ questions, answers, onAnswer }: {
  questions: SignPdfQuestion[];
  answers: Record<string, string>;
  onAnswer: (id: string, v: string) => void;
}) {
  useLang(); // re-render when the EN|ES toggle flips
  return (
    <>
      {questions.map(q => (
        <div key={q.id}>
          {q.section && <div className="pub-signup-pdf-section">{q.section}</div>}
          <label className="pub-absence-label" htmlFor={`su-pdfq-${q.id}`}>
            {q.label}
            {q.oneOf ? <span className="pub-signup-optional"> {t('su.atLeastOnePhone')}</span>
              : !q.required && <span className="pub-signup-optional"> {t('misc.optional')}</span>}
          </label>
          {q.type === 'tel' ? (
            <input id={`su-pdfq-${q.id}`} className="pub-absence-input" type="tel" inputMode="tel"
              autoComplete="off" maxLength={q.maxLength ?? 80}
              value={answers[q.id] ?? ''} onChange={e => onAnswer(q.id, e.target.value)} />
          ) : (
            <LineBox id={`su-pdfq-${q.id}`} className="pub-absence-input"
              autoComplete="off" maxLength={q.maxLength ?? 80}
              value={answers[q.id] ?? ''} onChange={e => onAnswer(q.id, e.target.value)} />
          )}
          {/* A full box drops the rest in silence, and this may be a child's medicine. */}
          {(answers[q.id] ?? '').length >= (q.maxLength ?? 80) && <div className="pub-signup-note" role="status">{t('su.pdfFull')}</div>}
        </div>
      ))}
    </>
  );
}

function QuestionField({ question, value, onChange, takenSlots, studentId, studentGrade, slotBookings }: {
  question: SignupQuestion;
  value: string;
  onChange: (v: string) => void;
  takenSlots?: Set<number>;
  studentId?: string;
  studentGrade?: string;
  slotBookings?: SignupSlotBooking[];
}) {
  useLang(); // re-render when the EN|ES toggle flips
  const label = (
    <label className="pub-absence-label" htmlFor={`su-q-${question.id}`}>
      {question.label}{!question.required && <span className="pub-signup-optional"> {t('misc.optional')}</span>}
    </label>
  );
  return (
    <div className="pub-signup-q">
      {label}
      {question.reference && <QuestionReference file={question.reference} />}
      {question.type === 'long' ? (
        <GrowTextarea id={`su-q-${question.id}`} className="pub-absence-input pub-signup-textarea"
          rows={4} maxLength={ANSWER_MAX} value={value} onChange={e => onChange(e.target.value)} />
      ) : question.type === 'choice' ? (
        <Pick id={`su-q-${question.id}`} className="pub-absence-input"
          value={value} onChange={e => onChange(e.target.value)}>
          <option value="">{t('su.choose')}</option>
          {(question.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}
        </Pick>
      ) : question.type === 'timeslot' ? (
        <div className="pub-signup-slots" id={`su-q-${question.id}`} tabIndex={-1} role="radiogroup" aria-label={question.label}>
          {(question.options ?? []).map((slot, i) => {
            const taken = takenSlots?.has(i) && !(studentId && slotBookings && slotHeldByStudent(slotBookings, question.id, i, studentId));
            const allowed = question.optionGrades?.[i];
            const gradeOk = !studentGrade || gradesMatchSlot(studentGrade, allowed);
            const blocked = !taken && !!studentGrade && !gradeOk;
            const gradeBadge = slotBlockedReason(allowed);
            const selected = value === slot;
            const disabled = taken || blocked;
            return (
              <button
                key={slot}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={disabled}
                className={`pub-signup-slot ${selected ? 'active' : ''} ${taken || blocked ? 'taken' : ''}`}
                onClick={() => { if (!disabled) onChange(selected ? '' : slot); }}
              >
                <span className="pub-signup-slot-time">{slot}</span>
                {taken && <span className="pub-signup-slot-badge">{t('su.taken')}</span>}
                {!taken && gradeBadge && (
                  <span className={`pub-signup-slot-badge ${blocked ? '' : 'pub-signup-slot-badge-limit'}`}>
                    {blocked ? t('su.notAvailable') : gradeBadge}
                  </span>
                )}
              </button>
            );
          })}
          {(question.options ?? []).length === 0 && (
            <div className="pub-signup-note">{t('su.noTimes')}</div>
          )}
        </div>
      ) : question.type === 'yesno' ? (
        <div className="pub-signup-yesno" id={`su-q-${question.id}`} tabIndex={-1}>
          {['Yes', 'No'].map(o => (
            <button
              key={o}
              type="button"
              className={`pub-signup-yesno-btn ${value === o ? 'active' : ''}`}
              onClick={() => onChange(value === o ? '' : o)}
            >
              {o === 'Yes' ? t('su.yes') : t('su.no')}
            </button>
          ))}
        </div>
      ) : (
        <LineBox id={`su-q-${question.id}`} className="pub-absence-input"
          maxLength={ANSWER_MAX} value={value} onChange={e => onChange(e.target.value)} />
      )}
      {question.help && <div className="pub-signup-note">{question.help}</div>}
    </div>
  );
}

function isImageAttachment(file: Attachment): boolean {
  return /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(file.name)
    || /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(file.url);
}

function QuestionReference({ file }: { file: Attachment }) {
  useLang(); // re-render when the EN|ES toggle flips
  if (isImageAttachment(file)) {
    return (
      <a className="pub-signup-ref" {...linkAttrs(file.url)}>
        <img className="pub-signup-ref-img" src={file.url} alt={file.name} />
      </a>
    );
  }
  return (
    <a className="pub-signup-ref-link" {...linkAttrs(file.url)}>
      <Paperclip size={14} /> {file.name || t('su.refFile')}
    </a>
  );
}

function matching(students: Student[], query: string): Student[] {
  const q = query.trim().toLowerCase();
  if (!q) return students;
  return students.filter(s =>
    s.name.toLowerCase().includes(q) || (s.preferredName ?? '').toLowerCase().includes(q));
}

/** 9th–12th, plus whatever the roster says when it isn't one of those (a
 *  college-credit or transfer label shouldn't vanish from the dropdown). */
function gradeChoices(rosterGrade?: string): string[] {
  const g = (rosterGrade ?? '').trim();
  return g && !GRADE_OPTIONS.includes(g) ? [...GRADE_OPTIONS, g] : GRADE_OPTIONS;
}

function deadlineLine(deadline: string, today: string): string {
  if (deadline < today) return t('su.closedOn', { date: fmtLongDateInline(deadline) });
  if (deadline === today) return t('su.closesToday');
  return t('su.by', { date: fmtLongDateInline(deadline) });
}

/** One plain sentence naming what's still missing — better than a dead
 *  button with no explanation, which is what students actually report. */
function whyNotYet(s: {
  effectiveGrade: string; gradeRequired: boolean; missing?: SignupQuestion;
  pdfWhy: Why | null;
  needsSignature: boolean; signature: string;
  needsGuardian: boolean; guardianName: string; guardianSignature: string;
  collectEmail: boolean; email: string; guardianEmail: string;
}): Why | null {
  if (s.gradeRequired && !s.effectiveGrade.trim()) return ['su-grade', t('su.why.grade')];
  if (s.collectEmail && !/.+@.+\..+/.test(s.email.trim())) return ['su-email', t(s.email.trim() ? 'su.why.email' : 'abs.why.email')];
  if (s.missing) return [`su-q-${s.missing.id}`, t('su.why.pdfField', { label: s.missing.label })];
  if (s.pdfWhy) return s.pdfWhy;
  if (s.needsSignature && s.signature.trim().length < 3) return ['su-sign', t('su.why.sign')];
  if (s.needsGuardian && (s.guardianName.trim().length < 2 || s.guardianSignature.trim().length < 3)) {
    return [s.guardianName.trim().length < 2 ? 'su-gname' : 'su-gsign', t('su.why.guardian')];
  }
  if (s.guardianEmail.trim() && !/.+@.+\..+/.test(s.guardianEmail.trim())) {
    return ['su-gemail', t('su.why.gEmail')];
  }
  return null;
}
