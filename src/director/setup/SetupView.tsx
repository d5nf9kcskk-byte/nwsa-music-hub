import { useRef, useState, type ReactNode, type Ref } from 'react';
import { ORG } from '../../org';
import { useEnsembles } from '../hooks/useEnsembles';
import { useEvents } from '../hooks/useEvents';
import { useStudents } from '../hooks/useStudents';
import { isMasterClass } from '../utils';
import { seedCalendar, seedSchoolCalendar, seedExtraSchedule } from '../seedCalendar';
import { seedAcademicClasses } from '../seedAcademicClasses';
import { seedMasterclasses } from '../seedMasterclasses';
import { seedCollegeProgram, collegeSeedSummary } from '../seedCollege';
import { ACADEMIC_CLASSES } from '../academicClasses';
import { MASTERCLASS_SECTIONS } from '../masterclassSections';
import { COLLEGE_CLASSES, COLLEGE_ENSEMBLES } from '../collegeClasses';
import { importContactsFile } from '../contactsImport';
import { RosterImport } from '../roster/RosterImport';
import { IcsImport } from '../schedule/IcsImport';
import { plainError } from '../../shared/plainError';
import '../locations/locations.css';
import { ask } from '../../shared/overlayBack';

/**
 * Setup and tools (#quiet-pages): the things a director does once a year, on
 * one page. They used to sit on the Calendar, Classes, College and Roster
 * toolbars all year. School builds only.
 */
export function SetupView() {
  const { events, loading: eventsLoading } = useEvents();
  const { ensembles, loading: ensemblesLoading } = useEnsembles();
  const { students } = useStudents();
  const [importing, setImporting] = useState<'roster' | 'calendar' | null>(null);
  const [contacts, setContacts] = useState({ said: '', error: false });

  // Until both lists are in, an empty calendar only means "not loaded yet".
  const ready = !eventsLoading && !ensemblesLoading;
  const has = (id: string) => ensembles.some(e => e.id === id);
  const noEvents = events.length === 0;
  const hasAcademic = ACADEMIC_CLASSES.every(c => has(c.id));
  const hasMaster = MASTERCLASS_SECTIONS.every(s => ensembles.some(e => e.id === s.id && isMasterClass(e)));

  async function onContactsFile(file: File | undefined) {
    if (!file) return;
    setContacts({ said: 'Loading contacts…', error: false });
    try {
      const count = await importContactsFile(JSON.parse(await file.text()), new Set(students.map(s => s.id)));
      setContacts({ said: `Loaded contact info for ${count} students.`, error: false });
    } catch (e) {
      setContacts({ said: `The contacts file did not load: ${e instanceof SyntaxError ? 'it is not a contacts file. Choose the .json file the contacts were saved in.' : plainError(e, 'check your connection, then try again.')}`, error: true });
    }
  }

  return (
    <div className="dir-tab-page">
      <div className="dir-page-body">
        {ORG.features.calendarSeed && (
          <section className="dir-setup">
            <h2 className="dir-section-title">Set up 2026-27</h2>
            {!ready ? <div className="dir-loc-empty">Loading…</div> : <>
              <SetupRow
                name="Whole season"
                note="The full year of NWSA rehearsals and classes, with the MDCPS and MDC calendars. It only runs on an empty calendar."
                there={!noEvents && 'The calendar has events'}
                run={async () => { await seedCalendar(); return 'The season is on the calendar.'; }}
              />
              <SetupRow
                name="School calendar"
                note="The MDCPS and MDC days: holidays, no-school days, term dates."
                there={events.some(e => e.ensembleIds.length === 0) && 'On the calendar'}
                run={async () => { await seedSchoolCalendar(); return 'The school calendar is on the Hub calendar.'; }}
              />
              <SetupRow
                name="Choir and class sessions"
                note="Writes every choir rehearsal and academic class of the year. If you run it again, any of them you cancelled, moved or edited go back to how they started."
                wait={noEvents ? 'Set up the whole season first.' : undefined}
                warn="Write every choir rehearsal and academic class of 2026-27 again? Any you cancelled, moved, edited or deleted go back to how they started. This cannot be undone."
                run={async () => {
                  const n = await seedExtraSchedule();
                  const r = await seedAcademicClasses();
                  return `Added ${n} choir and class sessions. Set up ${r.groups} class groups, enrolled ${r.enrolled} students, linked ${r.linked} sessions.`;
                }}
              />
              <SetupRow
                name="Academic class groups"
                note="A group with its own roster for each theory, history and vocal class."
                there={hasAcademic && 'All there'}
                run={async () => {
                  const r = await seedAcademicClasses();
                  return `Created ${r.groups} class groups, enrolled ${r.enrolled} students, linked ${r.linked} calendar sessions.`;
                }}
              />
              <SetupRow
                name="String master classes"
                note="One section for each string instrument, with its players in it."
                there={hasMaster && 'All there'}
                run={async () => {
                  const r = await seedMasterclasses();
                  return `Created ${r.groups} sections, enrolled ${r.enrolled} string players, replaced ${r.replaced} calendar blocks.`;
                }}
              />
              <SetupRow
                name="College program"
                note="Every college ensemble, class and class meeting that is missing. Nothing already there is changed."
                wait={noEvents && [...COLLEGE_ENSEMBLES, ...COLLEGE_CLASSES].every(c => ensembles.some(e => e.id === c.id && e.collegeLevel))
                  ? 'Set up the whole season first.' : undefined}
                run={async () => collegeSeedSummary(await seedCollegeProgram())}
              />
            </>}
          </section>
        )}

        <section className="dir-setup">
          <h2 className="dir-section-title">Load a file</h2>
          <Row name="Roster" note="A spreadsheet of students, saved as CSV.">
            <button type="button" className="dir-btn dir-btn-ghost dir-btn-compact" aria-label="Choose… a roster file" onClick={() => setImporting('roster')}>Choose…</button>
          </Row>
          <Row name="Calendar" note="An .ics calendar file from another program.">
            <button type="button" className="dir-btn dir-btn-ghost dir-btn-compact" aria-label="Choose… a calendar file" onClick={() => setImporting('calendar')}>Choose…</button>
          </Row>
          <Row
            name="Contacts"
            note="The private contacts file: student email, guardians and details. It replaces the email and phone on file for each student in it, who must already be on the roster."
            status={contacts.said}
            error={contacts.error}
          >
            <input
              type="file"
              accept=".json,application/json"
              aria-label="Contacts file"
              onChange={e => { void onContactsFile(e.target.files?.[0]); e.target.value = ''; }}
            />
          </Row>
        </section>
      </div>

      {importing === 'roster' && <RosterImport onClose={() => setImporting(null)} />}
      {importing === 'calendar' && <IcsImport onClose={() => setImporting(null)} />}
    </div>
  );
}

function Row({ name, note, status, error, sayRef, children }: {
  name: string; note: string; status?: string; error?: boolean; sayRef?: Ref<HTMLParagraphElement>; children: ReactNode;
}) {
  return (
    <div className="dir-setup-row">
      <div>
        <strong>{name}</strong>
        <p>{note}</p>
        {/* Always there, so a screen reader hears it fill in. */}
        <p ref={sayRef} tabIndex={-1} role="status" className={error ? 'dir-setup-error' : 'dir-setup-said'}>{status}</p>
      </div>
      {children}
    </div>
  );
}

/** One set-up step. `there`: what is already in place, so there is nothing to
 *  press. `wait`: what has to come first. `warn`: what a second run undoes. */
function SetupRow({ name, note, there, wait, warn, run }: {
  name: string; note: string; there?: string | false; wait?: string; warn?: string; run: () => Promise<string>;
}) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [said, setSaid] = useState('');
  const say = useRef<HTMLParagraphElement>(null);

  async function go() {
    if (warn && !(await ask(warn, 'Write again'))) return;
    setState('busy');
    setSaid('');
    try {
      setSaid(await run());
      setState('done');
    } catch (e) {
      setSaid(plainError(e, 'That did not finish. Check your connection, then try again.'));
      setState('error');
    }
    // The button may be gone now; leave the keyboard where the answer is.
    say.current?.focus();
  }

  // Mid-run the data arrives and `there` turns true before the step finishes;
  // the button keeps saying so until it has.
  const settled = state === 'done' ? 'Done' : state === 'idle' && there;
  const label = state === 'busy' ? 'Working…' : state === 'error' ? 'Try again' : 'Set up';
  return (
    <Row name={name} note={note} status={said || (state === 'idle' && !there ? wait : undefined)} error={state === 'error'} sayRef={say}>
      {settled ? <span className="dir-setup-done">{settled}</span> : (
        <button type="button" className="dir-btn dir-btn-ghost dir-btn-compact" onClick={go} disabled={state === 'busy' || !!wait} aria-label={`${label}: ${name}`}>
          {label}
        </button>
      )}
    </Row>
  );
}
