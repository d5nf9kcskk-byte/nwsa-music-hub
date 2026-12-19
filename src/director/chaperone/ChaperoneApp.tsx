import '../director.css';
import '../uiUpdates.css';
import '../dirShell.css';
import '../hub2Staff.css';
import '../signups/signups.css';
import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { LogOut, ChevronLeft, CheckCircle2, Car } from 'lucide-react';
import { ref as storageRef, getBlob } from 'firebase/storage';
import { storage } from '../firebaseAuth';
import { downloadCsv } from '../attendance/attendanceCsv';
import { StatusStrips } from '../../shared/StatusStrips';
import { useSignupForms, useSignupResponses, useSignupAudiences, latestPerStudent } from '../hooks/useSignups';
import { useTripArrivals, useTripPickups } from '../hooks/useTripArrivals';
import { FIXTURES_ON } from '../hooks/fixtures';
import { useStudentsPublic } from '../../public/hooks/usePublicRoster';
import { useCurrentDirector } from '../currentDirector';
import { eligibleForSignup, signupIsPublished } from '../../shared/signupEligibility';
import { chaperoneSees } from '../../shared/formKind';
import { parseName } from '../../shared/personName';
import { ORG } from '../../org';
import { SkipToMain } from '../../shared/SkipToMain';
import type { SignupForm, SignupResponse, Student } from '../types';

/**
 * The whole app for a Chaperone sign-in (#chaperone): field-trip forms
 * (permission slips), one roster per form of who has turned it in, and an
 * "Arrived" tick per student (#trip-arrivals) and a "Going home with a parent"
 * tick (#trip-pickups) for a student a parent collects instead of the bus
 * back. The two ticks are the ONLY writes a chaperone makes: head counts in
 * /tripArrivals and /tripPickups, never the roll, never `attendance`, never
 * the Gradebook. Otherwise read-only: firestore.rules
 * gives the role read on signupResponses + signupAudiences + tripArrivals.
 * Names come from studentsPublic, never the staff-only students collection.
 * The signed PDFs (emergency contacts, medical notes) are what a chaperone
 * carries them for: storage.rules lets the role READ them, and they open
 * through the signed-in session (getBlob), never a download URL.
 */
export function ChaperoneApp({ user, signOut, onExit }: { user: User; signOut: () => void; onExit?: () => void }) {
  const me = useCurrentDirector();
  const { forms, loading } = useSignupForms();
  const { responses } = useSignupResponses();
  const { byFormId: audiences } = useSignupAudiences();
  const { students } = useStudentsPublic();
  const [openId, setOpenId] = useState<string | null>(null);

  const trips = useMemo(
    () => forms
      .filter(f => chaperoneSees(f) && signupIsPublished(f))
      .sort((a, b) => (b.deadline ?? '').localeCompare(a.deadline ?? '')),
    [forms],
  );
  const open = trips.find(f => f.id === openId) ?? null;

  return (
    <div className="dir-app">
      <SkipToMain />
      <div className="dir-panel-banner no-print" role="note">
        <span className="dir-panel-banner-dot" />
        <span>Chaperone</span>
        <span className="dir-panel-banner-sub">{onExit ? '· Owner viewing as a chaperone. Arrived ticks are real.' : '· field trip forms and arrivals'}</span>
      </div>

      <header className="dir-header">
        <div className="dir-header-brand">
          <img src={`${import.meta.env.BASE_URL}${ORG.markFile}`} alt={ORG.orgShortName} className="dir-header-mark" />
          <div>
            <div className="dir-header-title">Field Trip Forms</div>
            <div className="dir-header-sub">
              <span className="dir-panel-tag">Chaperone</span> {me?.name ?? user.displayName ?? ORG.appName}
            </div>
          </div>
        </div>
        {onExit ? (
          <button className="dir-btn" style={{ flex: "0 0 auto" }} onClick={onExit}>Back to Director Panel</button>
        ) : (
          <button className="dir-header-icon-btn dir-trip-signout" onClick={signOut} aria-label="Sign out" title="Sign out">
            <LogOut size={18} />
          </button>
        )}
      </header>

      <main id="main" className="dir-content dir-trip-main" tabIndex={-1}>
        <StatusStrips />
        {open ? (
          <TripDetail
            form={open}
            responses={responses.filter(r => r.formId === open.id)}
            target={students.filter(s => eligibleForSignup(s, audienceOf(open, audiences)))}
            user={user}
            onBack={() => setOpenId(null)}
          />
        ) : loading ? (
          <p className="dir-empty-inline">Loading…</p>
        ) : trips.length === 0 ? (
          <div className="dir-empty">
            <h3>No field trip forms yet</h3>
            <p>When a director posts a permission slip, or shares a form with chaperones, it shows up here.</p>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
            {trips.map(f => {
              const { turnedIn, waiting } = tally(f, responses.filter(r => r.formId === f.id),
                students.filter(s => eligibleForSignup(s, audienceOf(f, audiences))));
              return (
                <button key={f.id} className="dir-signup-card" onClick={() => setOpenId(f.id)}>
                  <div className="dir-signup-card-head">
                    <span className="dir-signup-card-title">{f.title}</span>
                  </div>
                  <div className="dir-signup-card-meta">
                    {turnedIn.length} turned in · {waiting.length} still waiting
                    {f.deadline && <> · due {f.deadline}</>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

async function signedBytes(path: string): Promise<Blob> {
  // Fixture builds have no Storage: hand back the sample blank form so
  // "Open form" can be tried on a phone.
  if (!storage && FIXTURES_ON) return (await fetch(`${import.meta.env.BASE_URL}field-trip-freedom-tower-2026-10-04.pdf`)).blob();
  if (!storage) throw new Error('Storage not initialized');
  return Promise.race([
    getBlob(storageRef(storage, path)),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 30_000)),
  ]);
}

const safeName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, '-');

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName(name);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function TripDetail({ form, responses, target, user, onBack }: {
  form: SignupForm; responses: SignupResponse[]; target: Student[]; user: User; onBack: () => void;
}) {
  const { turnedIn, waiting } = tally(form, responses, target);
  const signed = turnedIn.filter(r => r.signedPdfPath);
  const { arrived, setArrival } = useTripArrivals(form.id);
  const { pickups, setPickup } = useTripPickups(form.id);
  const rows = rosterRows(target, turnedIn);
  const arrivedCount = rows.filter(r => arrived.has(r.id)).length;
  const goingHome = rows.filter(r => pickups.has(r.id));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function run(key: string, job: () => Promise<void>, failMsg: string) {
    if (busy) return;
    setBusy(key); setError('');
    try { await job(); } catch { setError(failMsg); } finally { setBusy(''); }
  }
  const openOne = (r: SignupResponse) => run(r.id, async () => {
    saveBlob(await signedBytes(r.signedPdfPath!), `${form.title} - ${r.studentName}.pdf`);
  }, 'That form could not be opened. Check your connection and try again.');
  const openAll = () => run('all', async () => {
    const { mergePdfs } = await import('../../shared/pdfStamp');
    const files = await Promise.all(signed.map(async r => (await signedBytes(r.signedPdfPath!)).arrayBuffer()));
    const merged = await mergePdfs(files);
    saveBlob(new Blob([merged as BlobPart], { type: 'application/pdf' }), `${form.title} - signed forms (${signed.length}).pdf`);
  }, 'The forms could not be put together. Check your connection, or open them one at a time.');
  async function toggle(studentId: string, on: boolean) {
    setError('');
    try { await setArrival(studentId, on, user.email ?? ''); }
    catch { setError('That tick did not save. Check your connection and try again.'); }
  }
  async function togglePickup(studentId: string, on: boolean) {
    setError('');
    try { await setPickup(studentId, on, user.email ?? ''); }
    catch { setError('That tick did not save. Check your connection and try again.'); }
  }
  const contacts = () => run('contacts', async () => {
    const { emergencyContactsCsv } = await import('../signups/emergencyContacts');
    downloadCsv(safeName(`${form.title} - emergency contacts.csv`),
      await emergencyContactsCsv(form, turnedIn, signedBytes));
  }, 'The emergency contacts could not be gathered. Check your connection and try again.');
  return (
    <div style={{ marginTop: 12 }}>
      <button className="dir-btn dir-btn-ghost dir-trip-btn" onClick={onBack}>
        <ChevronLeft size={16} /> All forms
      </button>
      <h2 style={{ margin: '16px 0 4px' }}>{form.title}</h2>
      <p className="dir-field-hint">
        {turnedIn.length} of {turnedIn.length + waiting.length} turned in · {arrivedCount} of {rows.length} arrived
        {goingHome.length > 0 && <> · {goingHome.length} going home with a parent</>}
        {form.deadline && <> · due {form.deadline}</>}
      </p>
      {goingHome.length > 0 && (
        <div className="dir-trip-pickups dir-card" role="note">
          <div className="dir-trip-pickups-head">
            <Car size={18} aria-hidden="true" />
            <strong>Not on the bus back ({goingHome.length})</strong>
          </div>
          <div>{goingHome.map(r => r.name).join('; ')}</div>
          <div className="dir-trip-meta">Going home with a parent. {rows.length - goingHome.length} ride the bus.</div>
        </div>
      )}
      {signed.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <button className="dir-btn dir-btn-primary dir-trip-btn" disabled={!!busy} onClick={() => void openAll()}>
            {busy === 'all' ? 'Opening…' : `All signed forms (${signed.length})`}
          </button>
          <button className="dir-btn dir-btn-ghost dir-trip-btn" disabled={!!busy} onClick={() => void contacts()}>
            {busy === 'contacts' ? 'Gathering…' : 'Emergency contacts sheet'}
          </button>
        </div>
      )}
      {error && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}

      <ul className="dir-trip-roster dir-card" aria-label="Everyone this form is for">
        {rows.length === 0 && <li className="dir-empty-inline">Nobody is on this form's list.</li>}
        {rows.map(row => {
          const r = row.response;
          const isIn = arrived.has(row.id);
          const goesHome = pickups.has(row.id);
          return (
            <li key={row.id} className="dir-trip-row">
              <div className="dir-trip-who">
                <div className="dir-trip-name">
                  {row.name}
                  {r && <CheckCircle2 size={18} className="dir-trip-done" aria-label="Form turned in" />}
                </div>
                <div className="dir-trip-meta">
                  {row.instrument && <span>{row.instrument}</span>}
                  {!r ? <span>No form yet</span>
                    : r.signedPdfPath ? (
                      <button className="dir-trip-open" disabled={!!busy} onClick={() => void openOne(r)}>
                        {busy === r.id ? 'Opening…' : 'Open form'}
                      </button>
                    ) : <span>Form in</span>}
                  {goesHome && <span className="dir-trip-home"><Car size={14} aria-hidden="true" /> Going home with a parent, not on the bus</span>}
                </div>
              </div>
              {row.canArrive && (
                <label className={`dir-trip-arrived${isIn ? ' on' : ''}`}>
                  <input type="checkbox" className="tick" checked={isIn} onChange={e => void toggle(row.id, e.target.checked)} />
                  <span>Arrived</span>
                </label>
              )}
              {row.canArrive && (
                <label className={`dir-trip-arrived${goesHome ? ' on' : ''}`}>
                  <input type="checkbox" className="tick" checked={goesHome} onChange={e => void togglePickup(row.id, e.target.checked)} />
                  <span>Parent pick-up</span>
                </label>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface RosterRow { id: string; name: string; instrument?: string; response?: SignupResponse; canArrive: boolean }

/** ONE list for the chaperone: everyone the form is for, plus anyone who
 *  turned it in from outside that list, alphabetical by last name. A response
 *  with no student record (an open form) can be shown but not ticked: the
 *  arrival doc is anchored on a students/{id}. */
function rosterRows(target: Student[], turnedIn: SignupResponse[]): RosterRow[] {
  const byStudent = new Map(turnedIn.filter(r => r.studentId).map(r => [r.studentId!, r]));
  const rows: RosterRow[] = target.map(s => ({
    id: s.id, name: s.name, instrument: s.instrument, response: byStudent.get(s.id), canArrive: true,
  }));
  const seen = new Set(target.map(s => s.id));
  for (const r of turnedIn) {
    if (r.studentId && seen.has(r.studentId)) continue;
    rows.push({ id: r.studentId ?? r.id, name: r.studentName, instrument: r.instrument, response: r, canArrive: !!r.studentId });
  }
  return rows.sort((a, b) => lastName(a.name).localeCompare(lastName(b.name)) || a.name.localeCompare(b.name));
}

function lastName(name: string): string {
  return parseName(name).last.toLowerCase();
}

/** Same counting as the director's Forms screen: newest response per
 *  student, withdrawn ones don't count, waiting = audience minus responders. */
function tally(_form: SignupForm, responses: SignupResponse[], target: Student[]) {
  const turnedIn = latestPerStudent(responses).filter(r => r.status !== 'withdrawn')
    .sort((a, b) => lastName(a.studentName).localeCompare(lastName(b.studentName)));
  const ids = new Set(turnedIn.map(r => r.studentId));
  const waiting = target.filter(s => !ids.has(s.id))
    .sort((a, b) => lastName(a.name).localeCompare(lastName(b.name)));
  return { turnedIn, waiting };
}

function audienceOf(f: SignupForm, audiences: Record<string, string[]>) {
  const mode = f.audienceMode ?? 'groups';
  return {
    mode,
    ensembleIds: f.ensembleIds ?? [],
    families: f.families ?? [],
    highSchoolOnly: mode === 'groups' ? f.highSchoolOnly : undefined,
    studentIds: mode === 'students' ? (audiences[f.id] ?? []) : undefined,
  };
}
