import { LineBox } from '../../shared/LineBox';
import { useMemo, useState } from 'react';
import { useBackCloses, useLeaveForm } from '../useLeaveForm';
import { Plus, Trash2, ShieldCheck, GraduationCap, UserCog, ClipboardList, Pencil, Lock, History, Activity, ChevronDown, ChevronUp, BookOpen, ChevronLeft, Eye } from 'lucide-react';
import { useDirectors, directorEmailId, directorRoles, directorRoleLabels, hasDirectorRole, primaryDirectorRole, BINDING_KEYS, isConfirmed, useSignInSwitch, useSignInAudit } from '../hooks/useDirectors';
import type { Director, DirectorRole } from '../hooks/useDirectors';
import { useLoginEvents, LOGIN_LOG_LIMIT } from '../hooks/useLoginEvents';
import { useActivityLog, ACTIVITY_LOG_LIMIT } from '../hooks/useActivityLog';
import { useStudents } from '../hooks/useStudents';
import { useEnsembles } from '../hooks/useEnsembles';
import { musicEnsembles, classGroups, performingEnsembles, ensembleColor } from '../utils';
import {
  ASSISTANT_CAPABILITIES,
  ASSISTANT_CAPABILITY_LABEL,
  STAFF_ROLE_LABEL,
  type AssistantCapability,
} from '../types';
import { assistantCapabilities } from '../directorRoles';
import { FilterMenu } from '../../shared/FilterMenu';
import { whenQueued } from '../writeStatus';
import {
  JAZZ_COMBO_NAME_PATTERN,
  assignmentSummary,
  hasJazzComboPattern,
} from '../directorAssignments';
import { syncAllEnsembleStaff } from '../groupStaff';
import { lookupMdcByLogin, lookupMdcByName } from '../staffMdcContacts';
import { studentMatchesQuery } from '../studentSearch';
import '../signups/signups.css';
import { GroupPicker } from '../components/GroupPicker';
import { splitAssigned, withClasses, withPerforming } from './assignedSlices';
import { ORG } from '../../org';
import { auth } from '../firebaseAuth';
import { ownerSendPasswordLink } from '../passwordSetupClient';
import { SCOPED_ROLES, SCOPED_ROLE_LABEL, SCOPED_ROLE_HINT, scopedRoleLabels, type ScopedRole } from '../scopedRoles';
import { EmailText } from '../../shared/EmailText';
import { plainError } from '../../shared/plainError';
import '../locations/locations.css';
import { ask, tell } from '../../shared/overlayBack';

// Build-time literal (vite.config.ts `define`): an adult orchestra has no
// teachers, classes or student assistants, so it is offered Director alone.
declare const __ORG_PERSONNEL__: boolean;

/** Staff passwords beside Google (#password-sign-in): off everywhere today, and never in a personnel build. */
const PASSWORD_SIGN_IN = !__ORG_PERSONNEL__ && ORG.features.passwordSignIn;

/** Human-readable label for each logged action slug. Falls back to the raw
 *  slug so a newly-added action still shows something before this map is
 *  updated. */
const ACTIVITY_LABEL: Record<string, string> = {
  'schedule.view': 'Opened the Schedule/Calendar',
  'member.open': 'Opened the musician hub',
  'part.open': 'Opened a part',
  'schedule.edit': 'Edited an event',
  'schedule.create': 'Created an event',
  'roster.view': 'Opened the Roster',
  'notes.save': 'Saved a rehearsal note',
  'attendance.save': 'Finished taking roll',
};
function activityLabel(a: { action: string; detail?: string }): string {
  const label = ACTIVITY_LABEL[a.action] ?? a.action;
  return a.detail ? `${label}: ${a.detail}` : label;
}

interface Props {
  /** Email of the signed-in director, so we can flag "you" and block self-removal. */
  currentEmail: string | null;
  /** Only the Owner may open this screen at all — DirectorApp already hides
   *  the nav entry for everyone else, but the component re-checks itself
   *  (defense in depth: this is the one screen that decides who else has
   *  access to the whole app). */
  currentRole: DirectorRole;
  /** When set, used instead of currentRole for the owner check (multi-role). */
  currentRoles?: DirectorRole[];
}

// Deliberately loose — just enough to catch typos, not to police valid addresses.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The words for each role live in types.ts (STAFF_ROLE_LABEL) so the Applied
// Teacher rename is one edit, not a grep. The stored value stays 'teacher'.
const ROLE_LABEL = STAFF_ROLE_LABEL;
const ROLE_ICON: Record<DirectorRole, typeof ShieldCheck> = {
  owner: ShieldCheck, director: UserCog, teacher: GraduationCap, classroom: BookOpen, assistant: ClipboardList, chaperone: Eye,
};

/**
 * Manage who can sign in and edit the Hub, and at what level (#roles).
 * Owner-only full page — the app hides this tab's nav entry for everyone else,
 * and firestore.rules independently refuses any write here from a non-Owner.
 * List and add/edit are separate page views so the long assignment form is
 * never cramped in a side drawer (one scroll owner: .dir-content).
 */
export function DirectorsManager({ currentEmail, currentRole, currentRoles }: Props) {
  const { directors, loading, addDirector, updateDirector, removeDirector } = useDirectors();
  const { ensembles } = useEnsembles();
  const [mode, setMode] = useState<'list' | 'add' | { edit: string }>('list');
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [showActivity, setShowActivity] = useState(false);

  const meId = currentEmail ? directorEmailId(currentEmail) : null;
  const isOwner = (currentRoles ?? [currentRole]).includes('owner');

  async function handleRemove(id: string) {
    setBusy(true);
    try {
      await removeDirector(id);
      setConfirmRemove(null);
    } finally {
      setBusy(false);
    }
  }

  // (#google-binding) Clear one person's tie to a Google account, for the
  // person who now signs in with a different one. The Hub ties them again,
  // by itself, the next time they open it. The Owner's own tie is not
  // offered: clearing it could not be undone from this screen.
  async function handleResetTie(d: Director) {
    if (!(await ask(
      `Reset the Google account on file for ${d.name || d.email}?\n\n`
      + 'Do this if they now sign in with a different Google account. '
      + 'The Hub offers them a one-tap "Confirm" the next time they open it.'
      + (!__ORG_PERSONNEL__ && d.staffPassword ? ' Their password is removed too; they can set it again from the sign-in screen.' : ''), 'Reset',
    ))) return;
    setBusy(true);
    try {
      await updateDirector(d.email, Object.fromEntries(BINDING_KEYS.map(k => [k, undefined])));
    } finally {
      setBusy(false);
    }
  }

  // (#google-binding) Whether only confirmed sign-ins are let in, and what
  // the server last did about it. Said here, to the Owner, and nowhere public.
  const signInSwitch = useSignInSwitch(isOwner);
  const signInAudit = useSignInAudit(isOwner);
  const lastRunWords = (() => {
    const r = signInSwitch?.lastRun;
    if (!r?.at) return '';
    const when = new Date(r.at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
    const what = r.result === 'on' ? 'turned on'
      : r.result === 'off' ? 'turned off'
      : r.result === 'refused' ? `NOT turned on: ${r.notConfirmed ?? 'some'} listed ${r.notConfirmed === 1 ? 'person is' : 'people are'} not confirmed yet`
      : r.result === 'cleared' ? `the Owner record was cleared (${r.cleared ?? 0})`
      : 'nothing changed';
    return ` Last run (${when}): ${what}.`;
  })();

  // (#password-sign-in) Take away one person's password. Their Google
  // sign-in is untouched, and they can set a password again by link.
  async function handleRemovePassword(d: Director) {
    if (!(await ask(
      `Remove the password for ${d.name || d.email}?\n\n`
      + 'They can still sign in with Google, and can set a new password from the sign-in screen.', 'Remove',
    ))) return;
    setBusy(true);
    try {
      await updateDirector(d.email, { passwordSet: undefined, staffPassword: undefined });
    } finally {
      setBusy(false);
    }
  }

  // (#password-sign-in) Have the Hub email one person their password link.
  // For someone who says no link arrives: an inbox gets only a few a day
  // when asked from the sign-in screen, and this one does not count there.
  async function handleSendPasswordLink(d: Director) {
    if (!(await ask(
      `Email a password link to ${d.name || d.email}?\n\n`
      + 'It goes to their own inbox and works once, for an hour. Nothing changes unless they use it.', 'Send',
    ))) return;
    setBusy(true);
    try {
      const idToken = await auth?.currentUser?.getIdToken();
      const answer = idToken ? await ownerSendPasswordLink(idToken, d.email) : { ok: false, message: 'Sign in again, then try.' };
      void tell(answer.ok ? `Sent to ${d.email}.` : (answer.message || 'That did not reach the Hub. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (!isOwner) {
    // Defense in depth: DirectorApp already hides the nav entry that opens
    // this, so reaching here means a stale tab/role change — say so plainly
    // rather than silently no-op'ing.
    return (
      <div className="dir-tab-page">
        <div className="dir-page-body">
          <div className="dir-loc-empty">
            <Lock size={16} style={{ verticalAlign: '-2px' }} /> Only the Owner can view or change who has access.
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'add') {
    return (
      <DirectorEditor
        onSave={async data => {
          await addDirector(data.email!, currentEmail ?? undefined, {
            name: data.name,
            roles: data.roles as Exclude<DirectorRole, 'owner'>[] | undefined,
            instruments: data.instruments,
            assignedStudentIds: data.assignedStudentIds,
            assignedEnsembleIds: data.assignedEnsembleIds,
            assistantCapabilities: data.assistantCapabilities,
            mdcEmail: data.mdcEmail,
            phone: data.phone,
          });
          const added: Director = {
            email: data.email!,
            name: data.name,
            roles: data.roles as DirectorRole[] | undefined,
            assignedEnsembleIds: data.assignedEnsembleIds,
            assignedEnsemblePatterns: data.assignedEnsemblePatterns,
            assistantCapabilities: data.assistantCapabilities,
            mdcEmail: data.mdcEmail,
            phone: data.phone,
          };
          await syncAllEnsembleStaff([...directors, added], ensembles);
          setMode('list');
        }}
        onClose={() => setMode('list')}
        existingEmails={directors.map(d => d.email)}
      />
    );
  }

  if (typeof mode === 'object') {
    const d = directors.find(x => x.email === mode.edit);
    // Gone (removed elsewhere / still loading) — fall back to the list.
    if (d) {
      return (
        <DirectorEditor
          director={d}
          onSave={async patch => {
            await updateDirector(d.email, patch);
            const next = directors.map(x => x.email === d.email ? { ...x, ...patch, email: d.email } : x);
            await syncAllEnsembleStaff(next, ensembles);
            setMode('list');
          }}
          onClose={() => setMode('list')}
        />
      );
    }
  }

  return (
    <div className="dir-tab-page">
      <div className="dir-page-body">
        {__ORG_PERSONNEL__ ? (
          <p className="dir-loc-hint" style={{ marginTop: 0 }}>
            Only you (the Owner) can see or change this list.
          </p>
        ) : (
          <p className="dir-loc-hint" style={{ marginTop: 0 }}>
            Only you (the Owner) can see or change this list. Each person can
            hold one or more access levels, and assign the ensembles they
            conduct or the class sections they teach. Applied Teachers get
            assigned students; Student Assistants and Classroom Teachers get
            their groups here too. What is ticked here is also what lands on
            that person&rsquo;s own calendar, so a director who teaches a class
            should have the class ticked as well as the ensembles.
          </p>
        )}

        {/* (#google-binding) The Owner's view of who is tied to their own
            Google account. The server does the tying, by itself, the next
            time each person opens an up-to-date copy of the Hub; this only
            shows it, and lets the Owner reset one. */}
        {directors.length > 0 && (
          <p className="dir-loc-hint">
            <ShieldCheck size={14} style={{ verticalAlign: '-2px' }} />{' '}
            <strong>Google accounts confirmed: {directors.filter(isConfirmed).length} of {directors.length}.</strong>{' '}
            Each person confirms with one tap when the Hub offers it (a note
            at the bottom of the screen, or straight after signing in).
            Anyone still “not confirmed yet” has not done that on an
            up-to-date copy of the Hub.
          </p>
        )}
        {signInSwitch && (
          <p className="dir-loc-hint">
            <Lock size={14} style={{ verticalAlign: '-2px' }} />{' '}
            <strong>Only confirmed Google accounts can sign in: {signInSwitch.required ? 'On' : 'Off'}.</strong>
            {lastRunWords}
          </p>
        )}
        {signInAudit?.at && (
          <p className="dir-loc-hint">
            <ShieldCheck size={14} style={{ verticalAlign: '-2px' }} />{' '}
            <strong>
              Last account check ({new Date(signInAudit.at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}):{' '}
              {signInAudit.result === 'OK' ? 'OK' : 'review needed'}.
            </strong>
            {signInAudit.needALook.length > 0 && <> Sign-in accounts to look at: {signInAudit.needALook.join(', ')}.</>}
            {signInAudit.listedWithNoAccount.length > 0 && <> Listed, and never signed in: {signInAudit.listedWithNoAccount.join(', ')}.</>}
          </p>
        )}

        {loading && directors.length === 0 && <div className="dir-loc-empty">Loading…</div>}
        {!loading && directors.length === 0 && (
          <div className="dir-loc-empty">{__ORG_PERSONNEL__ ? 'No admins listed yet. Add the first one below.' : 'No directors listed yet. Add the first one below.'}</div>
        )}

        {directors.map(d => {
          const roles = directorRoles(d);
          const roleLabel = __ORG_PERSONNEL__ ? scopedRoleLabels(d, directorRoleLabels(d)) : directorRoleLabels(d);
          const isSelf = d.email === meId;
          const Icon = ROLE_ICON[primaryDirectorRole(d)];
          return (
            <div key={d.email} className="dir-loc-row" style={confirmRemove === d.email ? { cursor: 'default', flexWrap: 'wrap' } : { cursor: 'default' }}>
              <Icon size={16} className="dir-loc-pin" />
              <div className="dir-loc-info">
                <div className="dir-loc-name">
                  <EmailText>{d.name || d.email}</EmailText>
                  {isSelf && <span className="dir-loc-label"> (you)</span>}
                </div>
                <div className="dir-ens-sub">
                  <EmailText>{d.name ? `${d.email}\u00a0· ` : ''}</EmailText>{roleLabel}
                  {hasDirectorRole(d, 'teacher') && d.instruments?.length ? `\u00a0· ${d.instruments.join(', ')}` : ''}
                  {(hasDirectorRole(d, 'director') || hasDirectorRole(d, 'classroom') || hasDirectorRole(d, 'assistant'))
                    && (d.assignedEnsembleIds?.length || d.assignedEnsemblePatterns?.length)
                    ? `\u00a0· ${assignmentSummary(d, ensembles)}`
                    : ''}
                  {hasDirectorRole(d, 'assistant') && assistantCapabilities(d).length
                    ? `\u00a0· +${assistantCapabilities(d).map(c => ASSISTANT_CAPABILITY_LABEL[c]).join(', ')}`
                    : ''}
                </div>
                <div className="dir-ens-sub">
                  {isConfirmed(d) ? (d.googleSub ? 'Google account confirmed' : 'Sign-in confirmed') : 'Google account not confirmed yet'}
                  {isConfirmed(d) && !isSelf && (
                    <>
                      {'\u00a0· '}
                      <button
                        type="button"
                        className="dir-tie-reset"
                        disabled={busy}
                        onClick={() => handleResetTie(d)}
                      >
                        Reset
                      </button>
                    </>
                  )}
                </div>
                {!__ORG_PERSONNEL__ && d.staffPassword && d.passwordSet && (
                  <div className="dir-ens-sub">
                    Has a password
                    {!isSelf && (
                      <>
                        {'\u00a0· '}
                        <button
                          type="button"
                          className="dir-tie-reset"
                          disabled={busy}
                          onClick={() => handleRemovePassword(d)}
                        >
                          Remove password
                        </button>
                      </>
                    )}
                  </div>
                )}
                {PASSWORD_SIGN_IN && (
                  <div className="dir-ens-sub">
                    <button
                      type="button"
                      className="dir-tie-reset"
                      disabled={busy}
                      onClick={() => handleSendPasswordLink(d)}
                    >
                      Email them a password link
                    </button>
                  </div>
                )}
              </div>
              {confirmRemove === d.email ? (__ORG_PERSONNEL__ ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8, flexBasis: '100%' }}>
                  <span className="dir-ens-sub" style={{ flex: '1 1 300px', textAlign: 'right' }}>Remove <EmailText>{d.name || d.email}</EmailText>? They lose access right away.</span>
                  <button className="dir-btn dir-btn-danger" onClick={() => handleRemove(d.email)} disabled={busy}>Remove</button>
                  <button className="dir-btn dir-btn-ghost" onClick={() => setConfirmRemove(null)} disabled={busy}>Cancel</button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  <button className="dir-btn dir-btn-danger" onClick={() => handleRemove(d.email)} disabled={busy}>Remove</button>
                  <button className="dir-btn dir-btn-ghost" onClick={() => setConfirmRemove(null)} disabled={busy}>Cancel</button>
                </div>
              )) : (
                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                  <button className="dir-icon-btn" onClick={() => setMode({ edit: d.email })} aria-label={`Edit ${d.email}`}>
                    <Pencil size={15} />
                  </button>
                  <button
                    className="dir-icon-btn"
                    onClick={() => setConfirmRemove(d.email)}
                    disabled={isSelf || roles.includes('owner')}
                    title={isSelf ? "You can't remove yourself" : roles.includes('owner') ? 'The Owner can’t be removed' : `Remove ${d.email}`}
                    aria-label={isSelf ? "You can't remove yourself" : `Remove ${d.email}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {/* Sign-in history (#login-history): Owner-only record of who signed
            in and when — every role: directors, teachers, assistants. */}
        <div className="dir-menu-divider" style={{ margin: '16px 0 10px' }} />
        <button
          className="dir-btn dir-btn-ghost"
          style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
          onClick={() => setShowLog(s => !s)}
          aria-expanded={showLog}
        >
          <History size={15} /> Sign-in history
          {showLog ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        {showLog && <LoginHistory />}

        {/* Activity log (#activity-log): Owner-only record of notable actions
            (opened Schedule, opened Roster, saved a rehearsal note, …) — not
            just sign-in. AISO has the History screen for it (#history). */}
        {!__ORG_PERSONNEL__ && <button
          className="dir-btn dir-btn-ghost"
          style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 }}
          onClick={() => setShowActivity(s => !s)}
          aria-expanded={showActivity}
        >
          <Activity size={15} /> Activity log
          {showActivity ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>}
        {showActivity && <ActivityHistory />}
      </div>

      <div className="dir-drawer-footer">
        <button className="dir-btn dir-btn-primary" onClick={() => setMode('add')}>
          <Plus size={16} style={{ verticalAlign: '-3px' }} />{__ORG_PERSONNEL__ ? ' Add an admin' : ' Add a director, teacher, or assistant'}
        </button>
      </div>
    </div>
  );
}

/** "Jul 28, 9:14 AM" — with the year added once it isn't this year's entry. */
function fmtLoginTime(at: number): string {
  const d = new Date(at);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/** Recent sign-ins, newest first (#login-history). Mounted only while the
 *  section is expanded so the log isn't read on every Directors open. */
function LoginHistory() {
  const { events, state } = useLoginEvents(true);
  if (state === 'error') return <div className="dir-loc-empty">Couldn’t load the sign-in log. Check your connection and reopen.</div>;
  if (state === 'loading' && events.length === 0) return <div className="dir-loc-empty">Loading sign-ins…</div>;
  if (events.length === 0) {
    return (
      <div className="dir-loc-empty">
        {__ORG_PERSONNEL__
          ? 'Nothing recorded yet. A sign-in is logged each time anyone on this list, or a player, signs in to the Hub from now on.'
          : <>Nothing recorded yet. A sign-in is logged each time a director, teacher,
        or student assistant opens the Hub from now on.</>}
      </div>
    );
  }
  return (
    <div>
      {events.map(ev => (
        <div key={ev.id} className="dir-loc-row" style={{ cursor: 'default' }}>
          <div className="dir-loc-info">
            <div className="dir-loc-name"><EmailText>{ev.name || ev.email}</EmailText></div>
            <div className="dir-ens-sub">
              <EmailText>{ev.name ? `${ev.email}\u00a0· ` : ''}</EmailText>{ROLE_LABEL[ev.role] ?? (__ORG_PERSONNEL__ ? SCOPED_ROLE_LABEL[ev.role as ScopedRole] ?? ((ev.role as string) === 'member' ? 'Player' : ev.role) : ev.role)}
            </div>
          </div>
          <span className="dir-ens-sub" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{fmtLoginTime(ev.at)}</span>
        </div>
      ))}
      <div className="dir-field-hint" style={{ marginTop: 6 }}>
        One entry per sign-in session&nbsp;· showing the most recent {LOGIN_LOG_LIMIT}.
      </div>
    </div>
  );
}

/** Recent activity, newest first (#activity-log). Mounted only while the
 *  section is expanded so the log isn't read on every Directors open. */
function ActivityHistory() {
  const { events, state } = useActivityLog(true);
  if (state === 'error') return <div className="dir-loc-empty">Couldn’t load the activity log. Check your connection and reopen.</div>;
  if (state === 'loading' && events.length === 0) return <div className="dir-loc-empty">Loading activity…</div>;
  if (events.length === 0) {
    return (
      <div className="dir-loc-empty">
        Nothing recorded yet. Actions like opening the Schedule or Roster, or
        saving a rehearsal note, are logged here from now on.
      </div>
    );
  }
  return (
    <div>
      {events.map(ev => (
        <div key={ev.id} className="dir-loc-row" style={{ cursor: 'default' }}>
          <div className="dir-loc-info">
            <div className="dir-loc-name">{activityLabel(ev)}</div>
            <div className="dir-ens-sub">
              <EmailText>{ev.name || ev.email}</EmailText>&nbsp;· {ROLE_LABEL[ev.role] ?? (__ORG_PERSONNEL__ ? SCOPED_ROLE_LABEL[ev.role as ScopedRole] ?? ((ev.role as string) === 'member' ? 'Player' : ev.role) : ev.role)}
            </div>
          </div>
          <span className="dir-ens-sub" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{fmtLoginTime(ev.at)}</span>
        </div>
      ))}
      <div className="dir-field-hint" style={{ marginTop: 6 }}>
        Showing the most recent {ACTIVITY_LOG_LIMIT}.
      </div>
    </div>
  );
}

/** Add/edit form: email (add only) + name + roles + (Applied Teacher) instruments &
 *  assigned students + (Student Assistant) assigned ensembles & optional
 *  capabilities. Full-page so the long checklist never fights a drawer scroller. */
function DirectorEditor({ director, onSave, onClose, existingEmails }: {
  director?: Director;
  onSave: (data: Partial<Director> & { email?: string; role?: undefined }) => Promise<void>;
  onClose: () => void;
  existingEmails?: string[];
}) {
  const { students } = useStudents();
  const { ensembles } = useEnsembles();
  const [email, setEmail] = useState(director?.email ?? '');
  const [name, setName] = useState(director?.name ?? '');
  const isOwnerRow = hasDirectorRole(director, 'owner');
  const initialRoles = director
    ? directorRoles(director).filter((r): r is Exclude<DirectorRole, 'owner'> => r !== 'owner')
    : __ORG_PERSONNEL__ ? [] : ['director' as const];
  const [roles, setRoles] = useState<Exclude<DirectorRole, 'owner'>[]>(initialRoles);
  const [instruments, setInstruments] = useState((director?.instruments ?? []).join(', '));
  const [assignedIds, setAssignedIds] = useState<string[]>(director?.assignedStudentIds ?? []);
  const [assignedEnsIds, setAssignedEnsIds] = useState<string[]>(director?.assignedEnsembleIds ?? []);
  const [caps, setCaps] = useState<AssistantCapability[]>(() => assistantCapabilities(director));
  const [allJazzCombos, setAllJazzCombos] = useState(hasJazzComboPattern(director));
  const [mdcEmail, setMdcEmail] = useState(() => {
    if (director?.mdcEmail) return director.mdcEmail;
    return lookupMdcByLogin(director?.email ?? '')?.mdcEmail
      ?? lookupMdcByName(director?.name)?.mdcEmail
      ?? '';
  });
  const [phone, setPhone] = useState(() => {
    if (director?.phone) return director.phone;
    return lookupMdcByLogin(director?.email ?? '')?.phone
      ?? lookupMdcByName(director?.name)?.phone
      ?? '';
  });
  const { typed, leave } = useLeaveForm({ email, name, roles, instruments, assignedIds, assignedEnsIds, caps, allJazzCombos, mdcEmail, phone });
  useBackCloses(() => leave(onClose));
  const [studentQuery, setStudentQuery] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const hasTeacher = roles.includes('teacher');
  const hasClassroom = roles.includes('classroom');
  const hasAssistant = roles.includes('assistant');
  const hasDirector = roles.includes('director');

  const performingEns = useMemo(
    () => performingEnsembles([...ensembles].sort((a, b) => a.order - b.order)),
    [ensembles],
  );

  function toggleRole(r: Exclude<DirectorRole, 'owner'>) {
    setRoles(cur => {
      if (cur.includes(r)) {
        const next = cur.filter(x => x !== r);
        // The Owner always keeps that level — additional roles may all be off.
        if (__ORG_PERSONNEL__ || isOwnerRow) return next;
        return next.length ? next : cur;
      }
      return [...cur, r];
    });
  }

  const activeStudents = useMemo(
    () => students.filter(s => s.status === 'Active').sort((a, b) => a.name.localeCompare(b.name)),
    [students],
  );
  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return activeStudents;
    return activeStudents.filter(s => studentMatchesQuery(s, q));
  }, [activeStudents, studentQuery]);

  function toggleStudent(id: string) {
    setAssignedIds(cur => cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]);
  }
  /** `assignedEnsembleIds` is ONE stored field that TWO controls each own a
   *  slice of — the performing picker above and the class picker below. The
   *  merge that keeps one from wiping the other lives in `assignedSlices.ts`
   *  and is pinned by its self-check; see that file for why. */
  const classIdSet = useMemo(() => new Set(classGroups(ensembles).map(e => e.id)), [ensembles]);
  const performingIdSet = useMemo(() => new Set(performingEns.map(e => e.id)), [performingEns]);
  const slices = splitAssigned(
    assignedEnsIds,
    id => classIdSet.has(id),
    id => performingIdSet.has(id),
  );

  const setPerformingIds = (ids: string[]) => setAssignedEnsIds(withPerforming(slices, ids));
  const setClassIds = (ids: string[]) => setAssignedEnsIds(withClasses(slices, ids));

  async function handleSave() {
    setError('');
    const id = directorEmailId(email);
    if (!director) {
      if (!EMAIL_RE.test(id)) { setError('Enter a valid email address.'); return; }
      if (existingEmails?.includes(id)) { setError('That person is already listed.'); return; }
    }
    if (!isOwnerRow && roles.length === 0) {
      setError('Pick at least one access level.');
      return;
    }
    if (hasAssistant && !assignedEnsIds.some(eid => musicEnsembles(ensembles).some(e => e.id === eid))) {
      setError('Pick at least one performing ensemble the assistant takes roll for.');
      return;
    }
    if (hasClassroom && !assignedEnsIds.some(eid => classGroups(ensembles).some(e => e.id === eid))) {
      setError('Pick at least one class section the classroom teacher covers.');
      return;
    }
    setSaving(true);
    try {
      await whenQueued(onSave({
        email: id,
        name: name.trim() || undefined,
        roles: isOwnerRow ? (['owner', ...roles] as DirectorRole[]) : roles,
        role: undefined,
        instruments: hasTeacher
          ? instruments.split(',').map(s => s.trim()).filter(Boolean)
          : undefined,
        assignedStudentIds: hasTeacher ? assignedIds : undefined,
        // Saved for an Applied Teacher too: a violin teacher who also runs
        // Violin Masterclass had nowhere to record it, so the group never
        // reached their calendar (#my-calendar).
        assignedEnsembleIds: (hasDirector || hasAssistant || hasClassroom || hasTeacher)
          ? assignedEnsIds : undefined,
        assignedEnsemblePatterns: allJazzCombos ? [JAZZ_COMBO_NAME_PATTERN] : undefined,
        assistantCapabilities: hasAssistant && caps.length ? caps : undefined,
        mdcEmail: mdcEmail.trim() || undefined,
        phone: phone.trim() || undefined,
      }));
    } catch (e) {
      setError(plainError(e, 'Could not save. Try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="dir-tab-page" data-typed={typed}>
      <div className="dir-sc-panel-head">
        <button className="dir-drawer-back" onClick={() => leave(onClose)}><ChevronLeft size={18} /> Back</button>
        <div className="dir-sc-student">
          <div className="dir-sc-student-name">{__ORG_PERSONNEL__ ? (director ? 'Edit admin' : 'Add an admin') : director ? 'Edit access' : 'Add access'}</div>
          {director && (
            <div className="dir-ens-sub"><EmailText>{director.name || director.email}</EmailText></div>
          )}
        </div>
      </div>

      <div className="dir-page-body">
        {!director && (
          <div className="dir-field">
            <label className="dir-label">{PASSWORD_SIGN_IN ? 'Sign-in email' : 'Google sign-in email'}</label>
            <LineBox className="dir-input" inputMode="email" value={email} placeholder="person@gmail.com" onChange={e => setEmail(e.target.value)} />
          </div>
        )}
        <div className="dir-field">
          <label className="dir-label">Name</label>
          <LineBox className="dir-input" value={name} placeholder={__ORG_PERSONNEL__ ? ((roles as string[]).includes('executive') ? 'Type their name: this level cannot fill it in' : 'Filled in the first time they sign in') : 'First captured automatically when they sign in'} onChange={e => setName(e.target.value)} />
        </div>
        <div className="dir-field">
          <label className="dir-label">{__ORG_PERSONNEL__ ? 'Work email' : 'MDC work email'}</label>
          <LineBox className="dir-input" inputMode="email" value={mdcEmail} placeholder={__ORG_PERSONNEL__ ? 'name@example.org' : 'name@mdc.edu'} onChange={e => setMdcEmail(e.target.value)} />
          <div className="dir-field-hint">{__ORG_PERSONNEL__ ? 'For the office. It is not the email used to sign in.' : 'Shown on ensemble and class pages, not the Gmail used to sign in.'}</div>
        </div>
        <div className="dir-field">
          <label className="dir-label">Office phone <span className="dir-label-hint">(optional)</span></label>
          <input className="dir-input" type="tel" value={phone} placeholder={__ORG_PERSONNEL__ ? undefined : '305-237-…'} onChange={e => setPhone(e.target.value)} />
        </div>
        {isOwnerRow && (__ORG_PERSONNEL__ ? (
          <div className="dir-field-hint" style={{ marginBottom: 8 }}>
            <ShieldCheck size={14} style={{ verticalAlign: '-2px' }} /> You are the Owner. That never changes.
          </div>
        ) : (
          <div className="dir-field-hint" style={{ marginBottom: 8 }}>
            <ShieldCheck size={14} style={{ verticalAlign: '-2px' }} /> You are the Owner. That never changes.
            Pick any <em>additional</em> levels below (e.g. Applied Teacher if you also teach private lessons).
          </div>
        ))}
        <div className="dir-field">
          <label className="dir-label">{isOwnerRow ? 'Additional access levels' : 'Access levels'}</label>
          <div className="dir-checkbox-group">
            {__ORG_PERSONNEL__ ? (
              // One level a line, with what it allows beside it, to read before it is ticked. A line is as tall as the box.
              <div className="dir-card" role="group" aria-label="Access levels" style={{ flex: '1 1 100%', fontSize: 14, lineHeight: '20px' }}>
                {/* Admin includes the smaller levels: ticking it clears them,
                    and an unticked one stays greyed while Admin is ticked. The
                    boxes always show what is stored, so an older entry holding
                    both shows both (and either can still be unticked). */}
                <label className="tick-row" style={{ alignItems: 'flex-start', paddingInline: '0 4px' }}>
                  <input type="checkbox" className="tick" checked={hasDirector} onChange={() => {
                    toggleRole('director');
                    if (!hasDirector) setRoles(cur => cur.filter(x => !(SCOPED_ROLES as readonly string[]).includes(x)));
                  }} />
                  <span><strong>Admin</strong>: full edit access everywhere except this screen.</span>
                </label>
                {/* The scoped roles (#aiso-roles): stored as plain strings. Executive Director is view only, so it is held by
                    itself (#executive-view): beside a level that changes things it would mean nothing. */}
                {SCOPED_ROLES.map(r => (
                  <label key={r} className="tick-row" style={{ alignItems: 'flex-start', paddingInline: '0 4px', color: hasDirector && !(roles as string[]).includes(r) ? 'var(--dir-text-muted)' : undefined }}>
                    <input type="checkbox" className="tick" disabled={hasDirector && !(roles as string[]).includes(r)} checked={(roles as string[]).includes(r)} onChange={() => {
                      toggleRole(r as unknown as Exclude<DirectorRole, 'owner'>);
                      if (!(roles as string[]).includes(r)) setRoles(cur => cur.filter(x => (x as string) === r || ((x as string) !== 'executive' && r !== 'executive') || !(SCOPED_ROLES as readonly string[]).includes(x)));
                    }} />
                    {/* The hint opens with the level's own name. */}
                    <span><strong>{SCOPED_ROLE_LABEL[r]}</strong>{SCOPED_ROLE_HINT[r].replace(` ${SCOPED_ROLE_LABEL[r]}:`, ':')}</span>
                  </label>
                ))}
              </div>
            ) : (
              <label className={`dir-checkbox-tag ${hasDirector ? 'checked' : ''}`}>
                <input type="checkbox" className="tick" checked={hasDirector} onChange={() => toggleRole('director')} />
                <UserCog size={14} /> {'Director'}
              </label>
            )}
            {!__ORG_PERSONNEL__ && <label className={`dir-checkbox-tag ${hasTeacher ? 'checked' : ''}`}>
              <input type="checkbox" className="tick" checked={hasTeacher} onChange={() => toggleRole('teacher')} />
              <GraduationCap size={14} /> Applied Teacher
            </label>}
            {!__ORG_PERSONNEL__ && <label className={`dir-checkbox-tag ${hasClassroom ? 'checked' : ''}`}>
              <input type="checkbox" className="tick" checked={hasClassroom} onChange={() => toggleRole('classroom')} />
              <BookOpen size={14} /> Classroom Teacher
            </label>}
            {!__ORG_PERSONNEL__ && <label className={`dir-checkbox-tag ${hasAssistant ? 'checked' : ''}`}>
              <input type="checkbox" className="tick" checked={hasAssistant} onChange={() => toggleRole('assistant')} />
              <ClipboardList size={14} /> Student Asst.
            </label>}
            {!__ORG_PERSONNEL__ && <label className={`dir-checkbox-tag ${roles.includes('chaperone') ? 'checked' : ''}`}>
              <input type="checkbox" className="tick" checked={roles.includes('chaperone')} onChange={() => toggleRole('chaperone')} />
              <Eye size={14} /> Chaperone
            </label>}
          </div>
          <div className="dir-field-hint">
            {__ORG_PERSONNEL__
              ? (isOwnerRow ? 'Owner already has full Hub access.' : hasDirector ? 'Admin already includes the levels below it.' : 'At least one level is required.')
              : isOwnerRow
              ? 'Owner already has full Hub access. Extra levels unlock their scoped tools: My Lessons for applied teaching, class roll/docs for classroom sections, etc.'
              : 'Pick every level that applies, e.g. a director who also teaches private lessons gets Director and Applied Teacher. At least one is required.'}
            {!__ORG_PERSONNEL__ && hasDirector && ' Director: full edit access everywhere except this screen.'}
            {hasTeacher && ' Applied Teacher: schedule and grade private lessons for assigned students.'}
            {hasClassroom && ' Classroom Teacher: roll, assignments, and documents for assigned class sections.'}
            {roles.includes('chaperone') && ' Chaperone: view field trip forms and who has turned them in. Nothing else, and cannot change anything.'}
            {hasAssistant && ' Student Assistant: take roll for assigned ensembles; optional extras below. Never contacts, notes, or grades.'}
          </div>
        </div>

        {(hasDirector || hasAssistant) && (
          <div className="dir-field">
            <label className="dir-label">
              {hasDirector && hasAssistant
                ? 'Performing ensembles they conduct / take roll for'
                : hasDirector
                  ? (__ORG_PERSONNEL__ ? 'Conducts' : 'Ensembles they conduct')
                  : 'Performing ensembles they take roll for'}
            </label>
            {hasAssistant && !hasDirector ? (
              <div className="dir-signup-audience-fm" style={{ maxWidth: 320 }}>
                <FilterMenu
                  prefix="dir"
                  allLabel="Choose ensembles…"
                  ariaLabel="Performing ensembles they take roll for"
                  options={performingEns.map(e => ({
                    value: e.id,
                    label: e.name,
                    color: ensembleColor(e),
                  }))}
                  selected={slices.performing}
                  onChange={setPerformingIds}
                />
              </div>
            ) : (
              <GroupPicker
                ensembles={performingEns}
                value={slices.performing}
                onChange={setPerformingIds}
                label="Performing ensembles they are assigned to"
                emptyLabel="None chosen. Tap to pick."
              />
            )}
            {!__ORG_PERSONNEL__ && hasDirector && (
              <label className={`dir-checkbox-tag ${allJazzCombos ? 'checked' : ''}`} style={{ marginTop: 8, display: 'inline-flex' }}>
                <input type="checkbox" className="tick" checked={allJazzCombos} onChange={() => setAllJazzCombos(v => !v)} />
                All Jazz Combos (including ones added later)
              </label>
            )}
            <div className="dir-field-hint">
              {hasDirector && (__ORG_PERSONNEL__ ? 'Pick the ensembles this person conducts.' : 'Pick every performing group this person leads: orchestras, bands, jazz, choir, etc.')}
              {hasAssistant && !hasDirector && 'Student Assistants can take roll only for the groups selected here.'}
            </div>
          </div>
        )}

        {hasAssistant && (
          <div className="dir-field">
            <label className="dir-label">Optional Student Assistant access</label>
            <div className="dir-signup-audience-fm" style={{ maxWidth: 320 }}>
              <FilterMenu
                prefix="dir"
                allLabel="Take roll only"
                ariaLabel="Optional Student Assistant access"
                options={ASSISTANT_CAPABILITIES.map(c => ({
                  value: c,
                  label: ASSISTANT_CAPABILITY_LABEL[c],
                }))}
                selected={caps}
                onChange={ids => setCaps(ids as AssistantCapability[])}
              />
            </div>
            <div className="dir-field-hint">
              Most assistants only take roll. Add rehearsals &amp; concerts, repertoire, forms,
              or announcements when you want them to help with those. Sensitive data (contacts,
              notes, grades) stays off-limits.
            </div>
          </div>
        )}

        {/* Class sections — offered to DIRECTORS too, not only Classroom
            Teachers (#my-calendar). A director who teaches AP Theory, a
            college course, or a master class had no checkbox for it anywhere
            on this screen: the picker above lists performingEnsembles() only,
            so `assignedEnsembleIds` could never hold a class for them. That
            field is the ONE answer to "whose group is this" — it drives the
            staff shown on a class page and the person's own calendar — so the
            gap read as "the Hub doesn't know I teach this."
            Access-neutral: every firestore.rules use of the field is gated on
            isAssistantRole()/isClassroomRole(), so ids added for a director or
            an applied teacher grant nothing new. */}
        {!__ORG_PERSONNEL__ && (hasDirector || hasClassroom || hasTeacher) && (
          <div className="dir-field">
            <label className="dir-label">Class sections they teach</label>
            <GroupPicker
              ensembles={classGroups([...ensembles].sort((a, b) => a.order - b.order))}
              value={slices.classes}
              onChange={setClassIds}
              label="Class sections they teach"
              emptyLabel="None chosen. Tap to pick."
            />
            <div className="dir-field-hint">
              Theory, music appreciation, college courses, master classes, and other class
              groups. {hasClassroom
                ? 'Classroom Teachers can take roll only for the sections picked here.'
                : 'Picking them here is what puts their meetings on this person’s own calendar and names them on the class page; it grants no extra access.'}
            </div>
          </div>
        )}

        {hasTeacher && (
          <>
            <div className="dir-field">
              <label className="dir-label">Instrument(s) taught</label>
              <LineBox className="dir-input" value={instruments} placeholder="e.g. Violin, Viola" onChange={e => setInstruments(e.target.value)} />
            </div>
            <div className="dir-field">
              <label className="dir-label">Assigned students ({assignedIds.length})</label>
              <LineBox
                className="dir-input"
                style={{ marginBottom: 6 }}
                placeholder="Search students…"
                value={studentQuery}
                onChange={e => setStudentQuery(e.target.value)}
              />
              <div className="tick-list" role="group" aria-label="Assigned students">
                {filteredStudents.map(s => (
                  <label key={s.id} className="tick-row">
                    <input type="checkbox" className="tick" checked={assignedIds.includes(s.id)} onChange={() => toggleStudent(s.id)} />
                    <span>{s.name}{s.instrument ? `\u00a0· ${s.instrument}` : ''}</span>
                  </label>
                ))}
                {filteredStudents.length === 0 && <div className="dir-loc-empty">No students match.</div>}
              </div>
              <div className="dir-field-hint">
                The applied teacher can adjust this list themselves later from their own lesson screen.
              </div>
            </div>
          </>
        )}

        {error && <div className="dir-sc-error">⚠ {error}</div>}
      </div>

      <div className="dir-drawer-footer">
        <button className="dir-btn dir-btn-ghost" onClick={() => leave(onClose)} disabled={saving}>Cancel</button>
        <button className="dir-btn dir-btn-primary" onClick={handleSave} disabled={saving || (!director && !email.trim())}>
          {saving ? 'Saving…' : director ? 'Save changes' : 'Add'}
        </button>
      </div>
    </div>
  );
}
