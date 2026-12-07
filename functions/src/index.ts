import { https, firestore, runWith } from 'firebase-functions/v1';
import Anthropic from '@anthropic-ai/sdk';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { ALLOWED_ORIGIN, buildLessonsIcs, tokenMatches, TOKEN_RE } from './lessonsFeed.ts';
import {
  buildAppointmentsIcs, parseFeedPath, tokenDocId,
  tokenMatches as apptTokenMatches,
} from './appointmentsFeed.ts';
import { buildStaffIcs, staffTokenDocId } from './staffFeed.ts';
import { getStorage } from 'firebase-admin/storage';
import {
  buildRecord, checkinDocId, decodePhoto, fail, loadSiteSettings, photoPath,
  resolveCheckinSettings, validate, PHOTO_BUCKET,
  guestNameOf, guestStudentId,
  type CheckinRequest,
} from './concertCheckin.ts';
import ORG from '../../config/orgs/nwsa.json' with { type: 'json' };
import {
  emailMatchesScans, loadEntryOnlyEventIds, loadGoals, tallyScans, NO_MATCH, TERMS as TALLY_TERMS,
  type ScanLike, type TallyRequest,
} from './concertTally.ts';
import { buildConfirmation } from './signupConfirmation.ts';
import { buildAbsenceReceipt } from './plannedAbsenceConfirmation.ts';
import { buildAbsenceDecision, buildCopyDecline } from './requestDecision.ts';
import type { CopyRequest } from '../../src/shared/copyRequest.ts';
import {
  attachmentsToSign, buildLessonLogMail, isDocId, queueRequestOk, signedUrlOptions,
  type AttachmentLink,
} from './lessonLogMail.ts';
import { buildGradeMail, queueRequestOk as gradeRequestOk } from './gradeMail.ts';
import {
  DELETE, WRITEBACK_TARGETS, isDocId as isMailDocId, mailVerdict, writebackFields,
} from './mailStatus.ts';
import { buildSubmissionReceipt, submissionReceiptId } from './submissionReceipt.ts';
import { composeSubmission as runComposeSubmission } from './composeSubmission.ts';
import { getAuth } from 'firebase-admin/auth';
import { getAppCheck } from 'firebase-admin/app-check';
import { bindGoogle as runBindGoogle, type BindClaims } from './googleBinding.ts';
import { googleBindingStore, verifyGoogleLive } from './googleBindingStore.ts';
import { staffFromToken } from './staffToken.ts';
import { callerAddress, completeSetup, ownerSendLink, requestSetup, type RequestOutcome } from './passwordSetup.ts';
import { passwordSetupStore } from './passwordSetupStore.ts';
import { getMessaging } from 'firebase-admin/messaging';
import { handleEventChange, sendTestAlert, type PushDeps } from './pushSend.ts';
import { draftSpanish, noteFromBody } from './bannerDrafter.ts';
import {
  isSubscriptionDocId, type PushEventLike, type PushSubscriptionDoc,
} from '../../src/shared/pushAlerts.ts';
import type {
  Assignment, AssignmentResult, Ensemble, Lesson, PlannedAbsence, SignupForm,
  SignupResponse, Student, StudentContact,
} from '../../src/director/types.ts';

initializeApp();

/**
 * The private lessons calendar, served live (#lessons-feed).
 *
 * Why this is a function and not a file: the static version wrote
 * `dist/feeds/lessons-<token>.ics`, and GitHub Pages IS the workflow
 * artifact — on a public repo anyone could download the run and take both
 * the schedule and the token. Nothing published through that pipeline can
 * hold a secret. Served from here, the calendar never enters the artifact,
 * it is built from Firestore at REQUEST time (so a lesson added at 2:15
 * shows on the next refresh rather than the next deploy), and deleting the
 * token revokes access on the very next fetch instead of the next build.
 *
 * Deliberately the v1 API: a v1 function's URL is
 * `https://<region>-<project>.cloudfunctions.net/<name>`, which the app can
 * construct from the project id alone. v2 hands out a Cloud Run hostname
 * containing a project hash that is not known until after the first deploy,
 * which would leave the director's panel unable to show them their own link.
 *
 * The function is intentionally open to unauthenticated callers — a calendar
 * app cannot sign in. The token in the path is the whole of the access
 * control, exactly as the director was told.
 */
export const lessonsFeed = https.onRequest(async (req, res) => {
  // One generic refusal for every failure. Never distinguish "no token doc"
  // from "wrong token" from "malformed" — that would turn this into an
  // oracle for probing.
  // Set on EVERY response, refusals included: the director's panel probes
  // this endpoint to tell "not deployed yet" from "live", and a browser
  // cannot read a 404 that carries no CORS header — it would look like a
  // network error and the panel could never tell the difference.
  res.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.set('Vary', 'Origin');

  const deny = () => {
    res.set('Cache-Control', 'no-store');
    res.status(404).type('text/plain').send('Not found');
  };

  if (req.method !== 'GET' && req.method !== 'HEAD') { deny(); return; }

  // /lessonsFeed/<token>.ics — the .ics suffix is what makes calendar apps
  // and Safari treat the response as a subscription rather than a download.
  const token = (req.path || '').replace(/^\/+/, '').replace(/\.ics$/i, '');
  if (!TOKEN_RE.test(token)) { deny(); return; }

  const db = getFirestore();
  let expected: string | undefined;
  try {
    const snap = await db.doc('feedSecrets/lessons').get();
    expected = snap.exists ? (snap.get('token') as string | undefined) : undefined;
  } catch {
    // A read failure must not look like a bad token to the caller, but it
    // also must not hand out the calendar. 503 so a calendar app retries.
    res.set('Cache-Control', 'no-store');
    res.status(503).type('text/plain').send('Temporarily unavailable');
    return;
  }
  if (!expected || !tokenMatches(token, expected)) { deny(); return; }

  const body = await buildLessonsIcs(db);
  res.set('Cache-Control', 'private, no-store');
  res.set('Content-Type', 'text/calendar; charset=utf-8');
  // A filename makes desktop clients name the calendar sensibly on save.
  res.set('Content-Disposition', 'inline; filename="lessons.ics"');
  res.status(200).send(body);
});


/**
 * One director's sign-up appointments, served live (#signup-appointments).
 *
 * `GET /appointmentsFeed/<email>/<token>.ics`
 *
 * A director builds a sign-up with time slots — auditions, chair placements,
 * college advising — and as students book them, each booking shows up here as
 * a real calendar appointment: who booked it, and everything they wrote on the
 * form. That last part is why this is a function and not a file. The answers
 * live in the staff-only `signupResponses`, and anything published through the
 * Pages pipeline is downloadable from a public workflow artifact (#lessons-feed
 * learned this the hard way). Nothing here may ever enter `dist/`.
 *
 * Built from Firestore per request, so freeing a slot removes the appointment
 * on the next refresh rather than the next deploy, and resetting the token is
 * instant revocation.
 *
 * Per-director, unlike the lessons calendar: this one carries a student's own
 * free text and contact details, and there is no reason for one director to
 * hold another's link. The email in the path is what keeps the token check a
 * direct get() plus a constant-time compare rather than a query keyed by the
 * secret itself.
 */
export const appointmentsFeed = https.onRequest(async (req, res) => {
  // Set on EVERY response, refusals included: the director's panel probes
  // this endpoint to tell "not deployed yet" from "live", and a browser
  // cannot read a 404 that carries no CORS header.
  res.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.set('Vary', 'Origin');

  // One generic refusal for every failure. A wrong email, a wrong token, a
  // director with no token yet, and a malformed path are indistinguishable —
  // otherwise this becomes an oracle for which staff addresses exist.
  const deny = () => {
    res.set('Cache-Control', 'no-store');
    res.status(404).type('text/plain').send('Not found');
  };

  if (req.method !== 'GET' && req.method !== 'HEAD') { deny(); return; }

  const parsed = parseFeedPath(req.path || '');
  if (!parsed) { deny(); return; }

  const db = getFirestore();
  let expected: string | undefined;
  try {
    const snap = await db.doc(`feedSecrets/${tokenDocId(parsed.email)}`).get();
    expected = snap.exists ? (snap.get('token') as string | undefined) : undefined;
  } catch {
    // A read failure must not look like a bad token, but it also must not
    // hand out the calendar. 503 so a calendar app retries.
    res.set('Cache-Control', 'no-store');
    res.status(503).type('text/plain').send('Temporarily unavailable');
    return;
  }
  if (!expected || !apptTokenMatches(parsed.token, expected)) { deny(); return; }

  const body = await buildAppointmentsIcs(db, parsed.email);
  res.set('Cache-Control', 'private, no-store');
  res.set('Content-Type', 'text/calendar; charset=utf-8');
  res.set('Content-Disposition', 'inline; filename="appointments.ics"');
  res.status(200).send(body);
});


/**
 * One staff member's own schedule, served live (#my-calendar).
 *
 * `GET /staffFeed/<email>/<token>.ics`
 *
 * "Only my ensembles, my classes, my students — separate from everything I
 * don't teach." Every role gets one: a director's conducted ensembles, a
 * classroom teacher's class meetings, an applied teacher's private lessons, a
 * student assistant's assigned rooms — plus the school-wide days that change
 * everyone's schedule.
 *
 * A function rather than a file, for both of the reasons the Hub already has
 * this shape:
 *
 *  • It carries an applied teacher's `lessons`, which are staff-only, and
 *    anything published through the Pages pipeline is downloadable from a
 *    public workflow artifact (#lessons-feed). Nothing here may enter `dist/`.
 *  • Membership is resolved from the `directors` doc at REQUEST time, so
 *    picking up an ensemble next term changes what arrives without anyone
 *    re-subscribing. A `view-<slug>.ics` cannot do that — its address IS the
 *    hash of its filters, so changing the filters changes the URL.
 *
 * Per-person, like the appointments feed and unlike the shared lessons one:
 * this calendar is somebody's own working week, and no colleague needs to
 * hold their link. Everything about the refusal posture below is copied from
 * that endpoint deliberately — same parse, same constant-time compare, same
 * single generic 404 — so a wrong address, a wrong token, and a person with
 * no link yet stay indistinguishable and this cannot be walked to find out
 * which staff addresses exist.
 */
export const staffFeed = https.onRequest(async (req, res) => {
  // Set on EVERY response, refusals included: the panel that offers this link
  // probes the endpoint to tell "not deployed yet" from "live", and a browser
  // cannot read a cross-origin 404 that carries no CORS header.
  res.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.set('Vary', 'Origin');

  const deny = () => {
    res.set('Cache-Control', 'no-store');
    res.status(404).type('text/plain').send('Not found');
  };

  if (req.method !== 'GET' && req.method !== 'HEAD') { deny(); return; }

  // Same `/lessonsFeed`-shaped path as the appointments feed, and the same
  // parser: the email is validated hard before it can become a Firestore
  // document path, because a segment carrying a slash would address a
  // different collection entirely.
  const parsed = parseFeedPath(req.path || '');
  if (!parsed) { deny(); return; }

  const db = getFirestore();
  let expected: string | undefined;
  try {
    const snap = await db.doc(`feedSecrets/${staffTokenDocId(parsed.email)}`).get();
    expected = snap.exists ? (snap.get('token') as string | undefined) : undefined;
  } catch {
    // A read failure must not look like a bad token, but it also must not
    // hand out the calendar. 503 so a calendar app retries.
    res.set('Cache-Control', 'no-store');
    res.status(503).type('text/plain').send('Temporarily unavailable');
    return;
  }
  if (!expected || !apptTokenMatches(parsed.token, expected)) { deny(); return; }

  const body = await buildStaffIcs(db, parsed.email);
  res.set('Cache-Control', 'private, no-store');
  res.set('Content-Type', 'text/calendar; charset=utf-8');
  res.set('Content-Disposition', 'inline; filename="my-schedule.ics"');
  res.status(200).send(body);
});


/**
 * Concert check-in / check-out (#concert-checkin).
 *
 * POST { eventId, studentId, email, kind: 'in'|'out', photo?: dataURL }
 *
 * Unauthenticated by necessity — students have no accounts, which is the same
 * reason the Hub's five public Firestore writes exist. What makes this a
 * function rather than a sixth of those: the time is stamped HERE. An
 * attendance record whose timestamp came from the phone of the person being
 * marked present is not evidence of anything.
 *
 * Every refusal carries a plain sentence for the student, because this runs
 * in a lobby with a line behind them: "Use your school email address" is
 * actionable, "permission-denied" is not. Unlike the lessons feed, refusals
 * here are not deliberately indistinguishable — there is no secret to probe
 * for, and a student who cannot tell why they were turned away just finds a
 * director instead.
 */
export const concertCheckin = https.onRequest(async (req, res) => {
  res.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.set('Vary', 'Origin');
  res.set('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    res.set('Access-Control-Max-Age', '3600');
    res.status(204).send('');
    return;
  }
  if (req.method !== 'POST') { res.status(405).json(fail('bad-request')); return; }

  const body = (req.body ?? {}) as CheckinRequest;
  const db = getFirestore();

  // Load the concert, the student, and any scan already on file, then let
  // validate() decide. The student is read from studentsPublic, not the
  // staff-only students collection: a door station needs a name and a
  // roster status, never a guardian phone number (#privacy).
  const eventId = typeof body.eventId === 'string' ? body.eventId : '';
  const kind = body.kind === 'out' ? 'out' : 'in';

  // The college door (#concert-checkin). A student who is not on the roster
  // yet sends a typed name and no student id; the id is DERIVED here from
  // their email, never accepted from the request — a caller that could name
  // its own student id could write onto a roster student's record. The
  // derivation is deterministic, which is what lets the check-out twenty
  // minutes later find the check-in.
  const guestName = guestNameOf(body);
  const guestEmail = guestName !== null ? String(body.email ?? '') : '';
  const studentId = guestName !== null
    ? guestStudentId(guestEmail)
    : (typeof body.studentId === 'string' ? body.studentId : '');

  let eventDoc, studentDoc, inDoc, outDoc, site;
  try {
    [eventDoc, studentDoc, inDoc, outDoc, site] = await Promise.all([
      eventId ? db.doc(`events/${eventId}`).get() : Promise.resolve(null),
      // No roster read on the college path: there is nothing to find, and
      // asking would only be a way to probe which ids exist.
      studentId && guestName === null ? db.doc(`studentsPublic/${studentId}`).get() : Promise.resolve(null),
      eventId && studentId ? db.doc(`concertCheckins/${checkinDocId(eventId, studentId, 'in')}`).get() : Promise.resolve(null),
      eventId && studentId ? db.doc(`concertCheckins/${checkinDocId(eventId, studentId, 'out')}`).get() : Promise.resolve(null),
      loadSiteSettings(db),
    ]);
  } catch {
    res.status(503).json({ ok: false, failure: 'bad-request', message: 'The Hub is busy. Try once more.' });
    return;
  }

  const event = eventDoc?.exists ? { id: eventDoc.id, ...eventDoc.data() } : null;
  const student = studentDoc?.exists ? studentDoc.data() ?? null : null;
  const settings = resolveCheckinSettings(event ?? {}, site);
  const now = Date.now();

  const verdict = validate(
    body, event, student, settings, ORG.timezone,
    { in: Boolean(inDoc?.exists), out: Boolean(outDoc?.exists) },
    now,
  );
  if (!verdict.ok) { res.status(200).json(verdict); return; }

  // The photo goes to Storage first: a record that claims a photoPath which
  // does not exist is worse than no record at all.
  const decoded = decodePhoto(body.photo);
  let storedPath: string | undefined;
  if (decoded) {
    storedPath = photoPath(eventId, studentId, kind, now);
    try {
      const bucket = PHOTO_BUCKET ? getStorage().bucket(PHOTO_BUCKET) : getStorage().bucket();
      await bucket.file(storedPath).save(decoded.bytes, {
        contentType: decoded.contentType,
        // No public link, ever. /checkins has no public read rule and this
        // object gets no download token — a director reads it signed in.
        metadata: { cacheControl: 'private, max-age=0, no-store' },
      });
    } catch {
      res.status(200).json(fail('bad-photo'));
      return;
    }
  }

  const record = buildRecord({
    event: event as never,
    // A guest's "student record" is the name they typed and the fact that
    // they are college. Grade is the honest one-word answer and it lands in
    // the column the cumulative CSV already has, so a director reading the
    // spreadsheet sees who these people are without a new column.
    student: guestName !== null ? { name: guestName, grade: 'College' } : (student ?? {}),
    body, studentId, kind, at: now,
    photoPath: storedPath, photoSkipped: !decoded,
  });

  try {
    // create(), not set(): the deterministic id plus a create is what makes a
    // duplicate scan impossible rather than merely unlikely.
    await db.doc(`concertCheckins/${checkinDocId(eventId, studentId, kind)}`).create(record);
  } catch {
    res.status(200).json(fail('already'));
    return;
  }

  res.status(200).json({ ok: true, kind, at: now });
});


/**
 * A student's own concert count (#concert-checkin).
 *
 * POST { studentId, email } → per-semester Required / Optional totals.
 *
 * Served here rather than read from the page because `concertCheckins` is
 * staff-only with no public projection: attendance is staff-only under the
 * Hub's privacy model, so counting it in the browser would mean publishing
 * it. The school email is the identity check — matched against the address on
 * the student's OWN records — so the page answers "how many have I done"
 * without becoming a lookup table of everybody's attendance. A wrong email
 * and a student with nothing on file get the SAME refusal, so it cannot be
 * walked to find out who has attended nothing.
 */
export const concertTally = https.onRequest(async (req, res) => {
  res.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.set('Vary', 'Origin');
  res.set('Cache-Control', 'private, no-store');

  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    res.set('Access-Control-Max-Age', '3600');
    res.status(204).send('');
    return;
  }
  if (req.method !== 'POST') { res.status(405).json({ ok: false, message: NO_MATCH }); return; }

  const body = (req.body ?? {}) as TallyRequest;
  const studentId = typeof body.studentId === 'string' ? body.studentId : '';
  const email = typeof body.email === 'string' ? body.email : '';
  if (!studentId || !email) { res.status(200).json({ ok: false, message: NO_MATCH }); return; }

  const db = getFirestore();
  let scans: ScanLike[];
  let goals: Record<string, { required?: number; optional?: number }>;
  let entryOnly: Set<string>;
  try {
    const [snap, g, eo] = await Promise.all([
      db.collection('concertCheckins').where('studentId', '==', studentId).get(),
      loadGoals(db),
      loadEntryOnlyEventIds(db),
    ]);
    scans = snap.docs.map(d => d.data() as ScanLike);
    goals = g;
    entryOnly = eo;
  } catch {
    res.status(503).json({ ok: false, message: 'The Hub is busy. Try once more.' });
    return;
  }

  if (!emailMatchesScans(email, scans)) {
    res.status(200).json({ ok: false, message: NO_MATCH });
    return;
  }

  const { terms, incomplete, credited } = tallyScans(scans, TALLY_TERMS, goals, entryOnly);
  res.status(200).json({ ok: true, terms, incomplete, credited });
});


/**
 * "Here is the time you signed up for", by email (#signups).
 *
 * Fires once per sign-up response and writes ONE doc into `mail` for the
 * Trigger Email extension to send. Setup — including the SMTP account, the
 * one part of this that cannot live in the repo — is in
 * docs/signup-confirmation-email.md.
 *
 * This runs server-side for a security reason, not a convenience one: the
 * extension sends whatever is written to `mail`, and a sign-up is an
 * UNAUTHENTICATED public write. Letting the browser write that doc would hand
 * the school's SMTP account to the internet — any recipient, any body, sent
 * as the school. `mail` is denied to every client in firestore.rules; the
 * Admin SDK here bypasses those rules, which is exactly why the recipient is
 * read off the STORED response rather than taken from anything a caller said.
 *
 * Failures are logged and swallowed. A confirmation email is a courtesy on
 * top of a sign-up that has ALREADY been saved — throwing would make Cloud
 * Functions retry the trigger and send duplicates, and could never un-take
 * the slot the student is holding.
 */
export const signupConfirmation = firestore
  .document('signupResponses/{responseId}')
  .onCreate(async (snap) => {
    const response = snap.data() as SignupResponse | undefined;
    if (!response?.formId) return;

    try {
      const db = getFirestore();
      const formSnap = await db.doc(`signupForms/${response.formId}`).get();
      if (!formSnap.exists) return;
      const form = { id: formSnap.id, ...formSnap.data() } as SignupForm;

      const mail = buildConfirmation(form, response, {
        orgName: ORG.appName,
        contactEmail: ORG.contactEmail,
        ics: {
          prodId: ORG.ics.prodId,
          uidDomain: ORG.ics.uidDomain,
          timezone: ORG.timezone,
          namePrefix: ORG.ics.namePrefix,
        },
      });
      // No address on the response — a form that collected none, or a student
      // who left it blank. Nothing to send, and not an error.
      if (!mail) return;

      await db.collection('mail').add(mail);
    } catch (err) {
      // Logged, never rethrown — see the note above on retries.
      console.error('signupConfirmation: could not queue the email', err);
    }
  });


/**
 * The absence-report confirmation email (#absence-report).
 *
 * Fires on every new `plannedAbsences` doc — both the original
 * PlannedAbsenceButton shape and the /absence report form's wider one, since
 * they are the same collection. `buildAbsenceReceipt` returns null for the
 * ordinary case (no email on the report, which is every doc the two older
 * writers create), and this function does nothing further when it does.
 */
export const plannedAbsenceConfirmation = firestore
  .document('plannedAbsences/{reportId}')
  .onCreate(async (snap) => {
    const report = snap.data() as PlannedAbsence | undefined;
    if (!report) return;

    try {
      const mail = buildAbsenceReceipt(report, {
        orgName: ORG.appName,
        contactEmail: ORG.contactEmail,
      });
      if (!mail) return;

      const db = getFirestore();
      await db.collection('mail').add(mail);
    } catch (err) {
      // Logged, never rethrown — see the note on signupConfirmation above. The
      // report itself already saved; a receipt that fails to send is a missed
      // email, not a lost report.
      console.error('plannedAbsenceConfirmation: could not queue the email', err);
    }
  });


/**
 * The answer to an absence request, mailed to the student (#requests).
 * Fires on every update; `buildAbsenceDecision` returns null for everything
 * that is not a decision made on the Requests screen.
 */
export const absenceDecisionMail = firestore
  .document('plannedAbsences/{reportId}')
  .onUpdate(async (change) => {
    try {
      const mail = buildAbsenceDecision(
        change.before.data() as PlannedAbsence, change.after.data() as PlannedAbsence,
        { orgName: ORG.appName, contactEmail: ORG.contactEmail });
      if (mail) await getFirestore().collection('mail').add(mail);
    } catch (err) {
      console.error('absenceDecisionMail: could not queue the email', err);
    }
  });

/** A copy request the director cannot make, mailed when the student left an
 *  address (#requests). "Copied" is not mailed. */
export const copyDeclineMail = firestore
  .document('copyRequests/{requestId}')
  .onUpdate(async (change) => {
    try {
      const mail = buildCopyDecline(
        change.before.data() as CopyRequest, change.after.data() as CopyRequest,
        { orgName: ORG.appName, contactEmail: ORG.contactEmail });
      if (mail) await getFirestore().collection('mail').add(mail);
    } catch (err) {
      console.error('copyDeclineMail: could not queue the email', err);
    }
  });


/**
 * The lesson-log family email (#applied).
 *
 * An Applied Teacher finishes a High School Lesson Log line and PRESSES send
 * — never a side effect of saving — which writes one doc to
 * `lessonLogMailQueue`. This turns that request into a real email.
 *
 * It replaces an external Power Automate flow that was specified but never
 * built, so until now every summary a teacher sent sat in the queue and no
 * family received one. Same shape as `signupConfirmation` above, same
 * extension, same SMTP account: there was no reason for a second system.
 *
 * The queue doc is a REQUEST and nothing in it is trusted — a signed-in
 * teacher wrote it and controls every field, `recipients` included. The
 * lesson id is the only thing read out of it; the content comes from the
 * stored lesson, the addresses from the student's own contact record, and
 * `queueRequestOk()` makes the stored lesson agree with the student
 * firestore.rules already bound the request to.
 *
 * The mail doc's id IS the queue doc's id, and it is created rather than
 * added: Cloud Functions deliver a trigger at least once, and a retry must
 * not mail a family the same lesson twice.
 */
export const lessonLogMailSend = firestore
  .document('lessonLogMailQueue/{queueId}')
  .onCreate(async (snap) => {
    const queued = (snap.data() ?? {}) as { lessonId?: unknown; studentId?: unknown };
    if (!isDocId(queued.lessonId)) return;

    try {
      const db = getFirestore();
      const lessonSnap = await db.doc(`lessons/${queued.lessonId}`).get();
      if (!lessonSnap.exists) return;
      const lesson = { id: lessonSnap.id, ...lessonSnap.data() } as Lesson;
      if (!queueRequestOk(queued, lesson) || !isDocId(lesson.studentId)) return;

      // The name comes from studentsPublic, not the staff-only students
      // collection — the same choice the lessons feed makes. An email needs a
      // name, never a guardian's phone number. The contact record is the one
      // staff-only read, and it is the ONLY source of addresses.
      const [studentSnap, contactSnap] = await Promise.all([
        db.doc(`studentsPublic/${lesson.studentId}`).get(),
        db.doc(`contacts/${lesson.studentId}`).get(),
      ]);

      // Files on the lesson (#lesson-attachments): one EXPIRING signed link
      // each, made here with the Admin SDK at the moment of the press. Never a
      // permanent download token. If signing fails (the runtime service
      // account lacks Token Creator on itself) the file is left out and the
      // email says one could not be linked; nothing falls back to a permanent
      // link. The URL is never logged: it is a bearer link until it expires.
      const links: AttachmentLink[] = [];
      let unlinked = 0;
      const files = attachmentsToSign(lesson);
      if (files.length) {
        const bucket = PHOTO_BUCKET ? getStorage().bucket(PHOTO_BUCKET) : getStorage().bucket();
        const opts = signedUrlOptions(Date.now());
        for (const f of files) {
          try {
            const [url] = await bucket.file(f.path).getSignedUrl(opts);
            links.push({ name: f.name, url });
          } catch (err) {
            unlinked += 1;
            console.error('lessonLogMailSend: could not sign an attachment link',
              (err as { code?: unknown })?.code ?? (err as Error)?.message ?? 'unknown');
          }
        }
      }

      const mail = buildLessonLogMail(
        lesson,
        studentSnap.exists ? ({ id: studentSnap.id, ...studentSnap.data() } as Student) : undefined,
        contactSnap.exists ? ({ id: contactSnap.id, ...contactSnap.data() } as StudentContact) : null,
        links,
        unlinked,
      );
      // No address on file, or a line that is not actually complete. Nothing
      // to send, and not an error.
      if (!mail) return;

      await db.doc(`mail/${snap.id}`).create(mail);
      await snap.ref.update({ processedAt: Date.now() });
    } catch (err) {
      // Logged, never rethrown. A rethrow makes Cloud Functions retry the
      // trigger, and the failure mode of retrying an email is a family
      // receiving the same lesson several times.
      console.error('lessonLogMailSend: could not queue the email', err);
    }
  });


/**
 * The grade email (#grade-email), really sent.
 *
 * Same shape as `lessonLogMailSend` above and for the same reasons: the queue
 * doc is written by a signed-in staff member who controls every field on it,
 * so it is a REQUEST and the content is rebuilt here from stored documents.
 * The marks come from `assignmentResults`, the exam from `assignments`, the
 * name from `studentsPublic` (never the staff-only `students` — an email needs
 * a name, not a home address), and the addresses from `contacts`.
 *
 * `ensembles` is read for one reason: `isAdultStudent`. A dual-enrollment
 * student is their own contact, and getting that wrong here would post a
 * college student's marks to a guardian an old import left on their record.
 * It is the same predicate the app uses, imported rather than re-spelled.
 */
export const gradeMailSend = firestore
  .document('gradeMailQueue/{queueId}')
  .onCreate(async (snap) => {
    const queued = (snap.data() ?? {}) as {
      assignmentId?: unknown; studentId?: unknown; resultId?: unknown; byEmail?: unknown;
    };
    if (!isDocId(queued.resultId) || !isDocId(queued.assignmentId) || !isDocId(queued.studentId)) return;

    try {
      const db = getFirestore();
      const resultSnap = await db.doc(`assignmentResults/${queued.resultId}`).get();
      if (!resultSnap.exists) return;
      const result = { id: resultSnap.id, ...resultSnap.data() } as AssignmentResult;
      // The stored row has to BE the one the request claims. `assignmentResults`
      // ids are random, so without this a request could name any row at all.
      if (!gradeRequestOk(queued, result)) return;

      // The signature is read from the requester's own directors doc, NOT from
      // the queue doc. It is the one piece of the body a client could otherwise
      // choose, and a staff member signing a family email as a colleague is not
      // a thing the school's mail account should make possible. The rules bind
      // `byEmail` to the caller's own token.
      const byEmail = typeof queued.byEmail === 'string' ? queued.byEmail : '';
      const [assignmentSnap, studentSnap, contactSnap, ensemblesSnap, directorSnap] = await Promise.all([
        db.doc(`assignments/${result.assignmentId}`).get(),
        db.doc(`studentsPublic/${result.studentId}`).get(),
        db.doc(`contacts/${result.studentId}`).get(),
        db.collection('ensembles').get(),
        byEmail ? db.doc(`directors/${byEmail}`).get() : Promise.resolve(null),
      ]);
      if (!assignmentSnap.exists) return;
      const assignment = assignmentSnap.data() as Assignment;
      const ensembles = ensemblesSnap.docs.map(d => ({ id: d.id, ...d.data() } as Ensemble));
      const groupName = (assignment.ensembleIds ?? [])
        .map(eid => ensembles.find(e => e.id === eid)?.name)
        .filter(Boolean)
        .join(', ');

      const mail = buildGradeMail({
        assignment,
        result,
        student: studentSnap.exists ? ({ id: studentSnap.id, ...studentSnap.data() } as Student) : undefined,
        contact: contactSnap.exists ? ({ id: contactSnap.id, ...contactSnap.data() } as StudentContact) : null,
        ensembles,
        groupName: groupName || undefined,
        fromName: typeof directorSnap?.data()?.name === 'string'
          ? String(directorSnap.data()!.name).slice(0, 80)
          : undefined,
      });
      // No address on file, or a row that is not actually graded. Nothing to
      // send, and not an error.
      if (!mail) return;

      // `create`, not `set`: the queue doc's id is the mail doc's id, so a
      // trigger that somehow fires twice for one request cannot send a family
      // the same marks twice.
      await db.doc(`mail/${snap.id}`).create(mail);
      // A RECEIPT — it exists only because the mail doc was really written.
      await resultSnap.ref.update({ gradeMailedAt: Date.now() });
      await snap.ref.update({ processedAt: Date.now() });
    } catch (err) {
      // Logged, never rethrown. A rethrow makes Cloud Functions retry the
      // trigger, and the failure mode of retrying an email is a family
      // receiving the same grade several times.
      console.error('gradeMailSend: could not queue the email', err);
    }
  });


/**
 * Carrying the mail server's verdict back to the record that claimed to send
 * (#mail-status).
 *
 * Every sending screen reported success the instant the `mail` doc was
 * written. The Trigger Email extension's answer arrives afterwards, on that
 * same doc, and `mail` is denied to every client — so no screen could read it
 * and none did. 36 messages failed between 2026-09-02 and 2026-09-23 with
 * `Missing credentials for "PLAIN"`, every one reported to its teacher as
 * emailed, including lesson summaries three families never received.
 *
 * A failure WITHDRAWS the claim rather than annotating it: `logMailedAt` is
 * deleted, so the row goes back to saying "Not emailed", which is true, and
 * the error beside it says why in words a teacher can act on.
 *
 * `onUpdate`, because the extension STAMPS an existing doc — the create is our
 * own write and carries no verdict. It writes only to `lessons` and
 * `assignmentResults`, never back to `mail`, so there is no trigger loop.
 */
export const mailStatusWriteback = firestore
  .document('mail/{mailId}')
  .onUpdate(async (change) => {
    const verdict = mailVerdict(change.after.data()?.delivery);
    // Still in flight. PENDING and PROCESSING are what every message looks
    // like for its first seconds; withdrawing "Emailed" for those would
    // flicker a warning at a teacher who did nothing wrong.
    if (!verdict) return;

    // Unchanged verdict — the extension touches the doc more than once, and
    // re-writing the same answer would churn `updatedAt` on a lesson for
    // nothing.
    const before = mailVerdict(change.before.data()?.delivery);
    if (before && before.sent === verdict.sent && before.error === verdict.error) return;

    const mailId = change.after.id;
    if (!isMailDocId(mailId)) return;

    try {
      const db = getFirestore();
      // The mail doc's id IS its queue doc's id, by construction in every
      // sender. A message from a sender with no queue — a sign-up
      // confirmation — matches nothing here and writes nothing, which is
      // right: no screen claims a sign-up receipt was emailed.
      for (const target of WRITEBACK_TARGETS) {
        const queueSnap = await db.doc(`${target.queue}/${mailId}`).get();
        if (!queueSnap.exists) continue;
        const recordId = queueSnap.get(target.idField);
        if (!isMailDocId(recordId)) continue;

        const fields = writebackFields(target, verdict, Date.now());
        const patch: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(fields)) {
          patch[k] = v === DELETE ? FieldValue.delete() : v;
        }
        // The record may have been deleted since — a lesson removed, a grade
        // cleared. Nothing to correct, and not an error.
        await db.doc(`${target.collection}/${recordId}`).update(patch).catch(() => {});
        return;
      }
    } catch (err) {
      // Logged, never rethrown: a retry here would re-write the same status.
      console.error('mailStatusWriteback: could not record the delivery result', err);
    }
  });


/**
 * The public "yes, it uploaded" receipt (#video-upload-reliability Phase 1).
 *
 * Fires on every new `assignmentSubmissions` doc — the Phase 0 direct write,
 * the Phase 2 chunked-upload function's own Admin SDK create, and the repair
 * script all create that doc, so one trigger here covers every path with no
 * extra wiring on any of them.
 *
 * Written through the Admin SDK specifically so no client can forge a
 * receipt: `submissionReceiptsPublic` denies every client write in
 * firestore.rules, so a receipt existing is proof that a real
 * assignmentSubmissions doc triggered it, not just that a browser claims one
 * exists. `.set()`, not `.create()` — a later submission for the same
 * (assignment, student) pair OVERWRITES the receipt with its own
 * submittedAt, which is what lets the submit page show the most recent
 * upload's date after "Upload another version?".
 */
export const submissionReceipt = firestore
  .document('assignmentSubmissions/{submissionId}')
  .onCreate(async (snap) => {
    const receipt = buildSubmissionReceipt(snap.data() ?? {});
    if (!receipt) return;

    try {
      const db = getFirestore();
      const id = submissionReceiptId(receipt.assignmentId, receipt.studentId);
      await db.doc(`submissionReceiptsPublic/${id}`).set(receipt);
    } catch (err) {
      // Logged, never rethrown — see the note on the mail triggers above. The
      // submission itself already saved; a receipt that fails to write is a
      // missed "Submitted" message next visit, not a lost video.
      console.error('submissionReceipt: could not write the public receipt', err);
    }
  });


/**
 * Finalize a chunked video upload (#video-upload-reliability Phase 2).
 *
 * POST { sessionId, assignmentId, studentId, studentName, fileName,
 *        contentType, chunkCount, totalSize, videoDurationSeconds,
 *        videoThumbnailUrl?, notes? }
 *
 * The browser has already uploaded every chunk directly to
 * submissions-parts/{assignmentId}/{studentId}/{sessionId}/{index} (an
 * unauthenticated Storage write, same posture as the five public Firestore
 * writes) — this is what turns those pieces into a real submission. It has
 * to be a function and not a client-side compose(): a GCS compose call
 * needs a service credential the browser never holds, and the combined-size
 * check against the assignment's real maxVideoSizeMB has to be real code —
 * storage.rules can only ever bound ONE chunk's size, never the sum.
 *
 * Unauthenticated for the same reason concertCheckin is: students have no
 * accounts. Refusals carry a plain sentence, same posture as concertCheckin
 * — a student mid-upload needs to know whether to try again, not decode a
 * generic 403.
 */
export const composeSubmission = https.onRequest(async (req, res) => {
  res.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.set('Vary', 'Origin');
  res.set('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    res.set('Access-Control-Max-Age', '3600');
    res.status(204).send('');
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, failure: 'bad-request', message: 'That did not reach the Hub correctly.' });
    return;
  }

  const outcome = await runComposeSubmission(req.body, {
    db: getFirestore(),
    bucket: getStorage().bucket(),
    now: Date.now,
  });
  res.status(200).json(outcome);
});


/* ── Web push for same-day changes (#push) ──────────────────────────────
 * The ONLY two senders. Logic lives in pushSend.ts (pinned by
 * pushSend.selfcheck.ts); these wire it to the Admin SDK. */

const KNOWN_ROLES = ['owner', 'director', 'teacher', 'classroom', 'assistant'];

/** isKnownRole() from firestore.rules, for a directors doc read server-side. */
function hasKnownRole(d: Record<string, unknown> | undefined): boolean {
  if (!d) return false;
  if (Array.isArray(d.roles)) return (d.roles as unknown[]).some(r => KNOWN_ROLES.includes(String(r)));
  return KNOWN_ROLES.includes(typeof d.role === 'string' ? d.role : 'director');
}

/** Is this Directors entry an Owner's? */
function isOwnerDoc(d: Record<string, unknown> | undefined): boolean {
  if (!d) return false;
  return Array.isArray(d.roles) ? (d.roles as unknown[]).includes('owner') : d.role === 'owner';
}

/**
 * The ONE way a function learns who is calling (#google-binding,
 * #password-sign-in): verify the token, then put it through the same staff
 * test the rules use
 * (staffToken.ts). Null means "not a sign-in the Hub honours" and the caller
 * answers 401; the role is still the caller's to check.
 */
async function staffFromIdToken(idToken: string) {
  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    // (#password-sign-in) The staff password arm is in the school's rules
    // only; a personnel org bundles this file too, and its rules drop it.
    return await staffFromToken(decoded, async email =>
      (await getFirestore().doc(`directors/${email}`).get()).data(),
    { staffPasswords: !(ORG.features as { personnel?: boolean }).personnel });
  } catch {
    return null;
  }
}

function pushDeps(): PushDeps {
  const db = getFirestore();
  return {
    async listSubscriptions() {
      const snap = await db.collection('pushSubscriptions').get();
      return snap.docs.map(d => ({ id: d.id, data: d.data() as PushSubscriptionDoc }));
    },
    async familiesOpen() {
      const snap = await db.doc('pushSettings/global').get();
      return snap.exists && snap.get('familiesOpen') === true;
    },
    async ensembleNames(ids) {
      const out: Record<string, string> = {};
      const refs = [...new Set(ids)].filter(Boolean).map(id => db.doc(`ensembles/${id}`));
      if (refs.length === 0) return out;
      const snaps = await db.getAll(...refs);
      for (const s of snaps) {
        const name = s.exists ? s.get('name') : undefined;
        if (typeof name === 'string' && name) out[s.id] = name;
      }
      return out;
    },
    async claimMarker(id) {
      try {
        await db.doc(`pushSent/${id}`).create({ at: FieldValue.serverTimestamp() });
        return true;
      } catch (err) {
        // ALREADY_EXISTS (6) = this change was already sent. Anything else is
        // a real failure and should retry the trigger.
        if ((err as { code?: number }).code === 6) return false;
        throw err;
      }
    },
    async send(messages) {
      const res = await getMessaging().sendEach(messages);
      return res.responses.map(r => ({ success: r.success, error: r.error ? { code: r.error.code } : undefined }));
    },
    async deleteSubscription(id) {
      await db.doc(`pushSubscriptions/${id}`).delete();
    },
    timeZone: ORG.timezone,
    publicUrl: ORG.publicUrl,
    icon: ORG.icons.icon192,
    now: () => new Date(),
  };
}

/**
 * A director changed an event happening TODAY — Change a Day (move, swap,
 * combine, cancel, close the school), or the quick Cancel / Back on — and the
 * change note is new. Push it to every device following that event's
 * ensembles (or to everyone, for a school-wide event), family devices only
 * while alerts are open to families. Sends once per change:
 * the marker in `pushSent` is claimed before anything goes out.
 */
export const pushOnEventChange = firestore
  .document('events/{eventId}')
  .onUpdate(async (change, context) => {
    const outcome = await handleEventChange(
      context.params.eventId as string,
      change.before.data() as PushEventLike,
      change.after.data() as PushEventLike,
      pushDeps(),
    );
    // Counts only: never a token, never a name.
    if (outcome.kind === 'sent') {
      console.log(`pushOnEventChange: ${outcome.recipients} device(s), ${outcome.sent} sent, `
        + `${outcome.failed} failed, ${outcome.removed} dead token(s) removed`);
    }
  });

/**
 * "Send a test alert to this phone" (#push trial). POST { subId } with the
 * caller's Firebase ID token as a Bearer header. The caller must be on the
 * allowlist with a known role and a verified email, and the subscription must
 * be THEIR OWN device (staffEmail), so this cannot be pointed at a family.
 */
export const pushTestAlert = https.onRequest(async (req, res) => {
  res.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.set('Vary', 'Origin');
  res.set('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.set('Access-Control-Max-Age', '3600');
    res.status(204).send('');
    return;
  }
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (req.method !== 'POST') { refuse(405, 'That did not reach the Hub correctly.'); return; }

  const header = req.get('Authorization') ?? '';
  const idToken = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!idToken) { refuse(401, 'Sign in again, then try.'); return; }
  const staff = await staffFromIdToken(idToken);
  if (!staff) { refuse(401, 'Sign in again, then try.'); return; }
  const email = staff.email;

  const db = getFirestore();
  if (!hasKnownRole(staff.director)) { refuse(403, 'This account cannot send test alerts.'); return; }

  const subId = typeof req.body?.subId === 'string' ? req.body.subId : '';
  if (!isSubscriptionDocId(subId)) { refuse(400, 'Turn alerts on for this phone first.'); return; }
  const sub = await db.doc(`pushSubscriptions/${subId}`).get();
  const data = sub.data() as PushSubscriptionDoc | undefined;
  if (!sub.exists || !data || data.staffEmail !== email) {
    refuse(404, 'This phone is not signed up for alerts. Turn alerts on again.');
    return;
  }
  const r = await sendTestAlert({ id: subId, data }, pushDeps());
  if (r.ok) { res.status(200).json({ ok: true }); return; }
  console.error('pushTestAlert: FCM refused the send', r.code ?? 'unknown');
  res.status(200).json({
    ok: false,
    code: r.code ?? 'unknown',
    message: 'Firebase Cloud Messaging refused the alert. Turn alerts off and on again on this phone.',
  });
});

/**
 * The Spanish banner drafter (#banner-drafter). A signed-in staff member sends
 * the English change note they just wrote; this answers with a Spanish draft
 * for their box. It writes nothing: the director edits the draft, and their
 * own Save is the only thing that puts `changeNoteEs` on an event.
 *
 * Only `req.body.note` is read, and only the note reaches the model
 * (`draftRequest` in bannerDrafter.ts, pinned by bannerDrafter.selfcheck.ts).
 * The caller's email is used for the staff check and never leaves this file.
 *
 * NOT in the deploy list: ANTHROPIC_API_KEY must exist in Secret Manager
 * first, or naming it fails the deploy. docs/banner-drafter.md.
 *
 * The secret is named as a STRING, never `defineSecret()`. A defineSecret
 * param is resolved for the whole codebase BEFORE `--only` filters anything
 * (firebase-tools prepare.ts → resolveParams → handleSecret), so a missing
 * secret would fail the deploy of every OTHER function too, even with this
 * one left off the list. A string secret is checked only for the functions
 * being deployed (secretsAreValid(matchingBackend)). Same Secret Manager
 * secret, mounted as process.env.ANTHROPIC_API_KEY.
 */
export const draftChangeNoteEs = runWith({ secrets: ['ANTHROPIC_API_KEY'] }).https.onRequest(async (req, res) => {
  res.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.set('Vary', 'Origin');
  res.set('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.set('Access-Control-Max-Age', '3600');
    res.status(204).send('');
    return;
  }
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (req.method !== 'POST') { refuse(405, 'That did not reach the Hub correctly.'); return; }

  const header = req.get('Authorization') ?? '';
  const idToken = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!idToken) { refuse(401, 'Sign in again, then try.'); return; }
  const staff = await staffFromIdToken(idToken);
  if (!staff) { refuse(401, 'Sign in again, then try.'); return; }
  if (!hasKnownRole(staff.director)) { refuse(403, 'This account cannot use the drafter.'); return; }

  const input = noteFromBody(req.body);
  if (!input.ok) { refuse(400, input.message); return; }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) { refuse(503, 'The drafter is not set up. Type the Spanish yourself.'); return; }
  const client = new Anthropic({ apiKey });
  const r = await draftSpanish(input.note, request => client.beta.messages.create(request));
  if (r.ok) { res.status(200).json({ ok: true, draft: r.draft }); return; }
  refuse(r.status, r.message);
});

/**
 * Tie a listed person to their own Google account (#google-binding). POST
 * with the caller's Firebase ID token as a Bearer header, and in the body
 * the token Google signed at that same sign-in: { googleIdToken }. The app
 * calls it by itself, straight after a Google sign-in.
 *
 * It records, on the entry, Google's id for the person and the one Hub
 * sign-in account that is theirs, which it makes afresh. It takes who the
 * person is, and that their address is verified, from Google's token alone.
 * The rule and the reasons are in googleBinding.ts. Answers
 * { ok: true, status } with one of: bound, again (sign in with the same
 * Google sign-in again), not-listed, mismatch, other-account. It speaks only
 * about the caller's own sign-in.
 */
export const bindGoogle = https.onRequest(async (req, res) => {
  res.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.set('Vary', 'Origin');
  res.set('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.set('Access-Control-Max-Age', '3600');
    res.status(204).send('');
    return;
  }
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  // Opened in a browser, this line is how the Owner can tell the function is there.
  if (req.method !== 'POST') { refuse(405, 'The Hub sign-in helper is here. It only answers the Hub itself.'); return; }

  const header = req.get('Authorization') ?? '';
  const idToken = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!idToken) { refuse(401, 'Sign in again, then try.'); return; }
  let claims: BindClaims;
  try {
    claims = await getAuth().verifyIdToken(idToken);
  } catch {
    refuse(401, 'Sign in again, then try.');
    return;
  }
  try {
    const status = await runBindGoogle(googleBindingStore(getFirestore(), getAuth(), verifyGoogleLive), claims, req.body?.googleIdToken);
    res.status(200).json({ ok: true, status });
  } catch (err) {
    // The code only: never the address or the token.
    console.error('bindGoogle failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    refuse(500, 'That did not work on our side. Try again in a moment.');
  }
});

/**
 * Set or reset a staff password (#password-sign-in). POST JSON, three actions:
 *
 *   { action: 'owner-send', email }          the OWNER, signed in, has the
 *                                            Hub email one listed person a
 *                                            link (Directors screen). Outside
 *                                            that inbox's own caps.
 *   { action: 'request', email }             email a one-time link, if the
 *                                            address is on the Directors list.
 *                                            Changes nothing. Same answer
 *                                            whether or not it is listed.
 *   { action: 'complete', token, password }  the link was opened: make the
 *                                            person's account afresh with the
 *                                            password its holder chose, and
 *                                            record it on their entry.
 *
 * Nothing about anyone's account changes without the token from their own
 * inbox. The rules and the reasons are in passwordSetup.ts.
 *
 * Answers nothing at all (404) until the org turns `features.passwordSignIn`
 * on, so deploying it changes nothing for anyone. App Check is REQUIRED: a
 * request with no valid App Check token is refused before anything is read.
 */
export const passwordSetup = https.onRequest(async (req, res) => {
  res.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.set('Vary', 'Origin');
  res.set('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Firebase-AppCheck');
    res.set('Access-Control-Max-Age', '3600');
    res.status(204).send('');
    return;
  }
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (!ORG.features.passwordSignIn) { refuse(404, 'Not available.'); return; }
  if (req.method !== 'POST') { refuse(405, 'That did not reach the Hub correctly.'); return; }
  try {
    await getAppCheck().verifyToken(req.get('X-Firebase-AppCheck') ?? '');
  } catch {
    refuse(401, 'That did not reach the Hub correctly. Reload the page and try again.');
    return;
  }

  const deps = passwordSetupStore(getFirestore(), getAuth(), { publicUrl: ORG.publicUrl, appName: ORG.appName }, 'staff');
  // Counted by the address Google's front end appended, never by one the
  // caller sent (passwordSetup.ts callerAddress).
  const caller = callerAddress(req.get('X-Forwarded-For'), req.socket?.remoteAddress);
  const action: unknown = req.body?.action;

  if (action === 'owner-send') {
    // The Owner, and only the Owner, by the same staff test every other
    // function uses. The link still goes to the person's own inbox, and
    // nothing changes until they use it.
    const header = req.get('Authorization') ?? '';
    const idToken = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!idToken) { refuse(401, 'Sign in again, then try.'); return; }
    const staff = await staffFromIdToken(idToken);
    if (!staff) { refuse(401, 'Sign in again, then try.'); return; }
    if (!hasKnownRole(staff.director)) { refuse(403, 'Only the Owner can do this.'); return; }
    if (!isOwnerDoc(staff.director)) { refuse(403, 'Only the Owner can do this.'); return; }
    try {
      const sent = await ownerSendLink(deps, req.body?.email);
      if (sent === 'sent') res.status(200).json({ ok: true, sent: true });
      else if (sent === 'limited') refuse(429, 'The Hub has sent too many of these this hour. Try again in an hour.');
      else refuse(404, 'That address is not on the Directors list.');
    } catch (err) {
      console.error('passwordSetup owner-send failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
      refuse(400, 'That did not work on our side. Try again in a moment.');
    }
    return;
  }

  if (action === 'request') {
    let outcome: RequestOutcome = 'ok';
    try {
      outcome = await requestSetup(deps, req.body?.email, caller);
    } catch (err) {
      // A failure answers exactly like success: an error here must not be a
      // way to learn which addresses are listed. The code only, never the address.
      console.error('passwordSetup request failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    }
    if (outcome === 'limited') { refuse(429, 'Too many tries. Wait a few minutes and try again.'); return; }
    res.status(200).json({ ok: true });
    return;
  }

  if (action === 'complete') {
    // ONE answer for every way this can fail once the link has been looked
    // at (an unknown, used or expired link, a password the rules above
    // refuse, a person no longer listed, an error on our side): the same
    // status and the same words, so a failed attempt says nothing about the
    // link, the address or the list. The screen checks the password before
    // it sends, so a real person is told what is wrong with it there.
    // Two other answers, and after either the link still works. "Too many
    // tries" is decided before the link is looked at, so it says nothing
    // about it. "Busy" means the Hub was still finishing another request
    // for the same person; it is said only to someone holding a real link.
    let done: string | null = null;
    let limited = false;
    let busy = false;
    try {
      const outcome = await completeSetup(deps, req.body?.token, req.body?.password, caller);
      if (outcome.status === 'done') done = outcome.email;
      limited = outcome.status === 'limited';
      busy = outcome.status === 'busy';
    } catch (err) {
      console.error('passwordSetup complete failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    }
    if (done) res.status(200).json({ ok: true, email: done });
    else if (limited) refuse(429, 'Too many tries from this network just now. Wait a few minutes and open your link again. It still works.');
    else if (busy) refuse(503, 'The Hub was still finishing something else for you. Your link has not been used. Wait a minute and open it again.');
    else refuse(400, 'That link did not work. It may have expired or been used already. Ask for a new one.');
    return;
  }

  refuse(400, 'That did not reach the Hub correctly.');
});
