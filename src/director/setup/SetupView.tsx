import { useState, type ReactNode } from 'react';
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
      setContacts({ said: `The contacts file did not load: ${e instanceof Error ? e.message : String(e)}`, error: true });
    }
  }

  return (
    <div className="dir-tab-page">
      <div className="dir-page-body">
        {ORG.features.calendarSeed && (
          <section className="dir-setup">
            <h2 className="dir-section-title">Set up the year</h2>
            {!ready ? <div className="dir-loc-empty">Loading…</div> : <>
              <SetupRow
                name="Whole season"
                note="The full year of NWSA rehearsals and classes, with the MDCPS and MDC calendars. Only for an empty calendar."
                done={!noEvents}
                run={async () => { await seedCalendar(); return 'The season is on the calendar.'; }}
              />
              <SetupRow
                name="School calendar"
                note="The MDCPS and MDC days: holidays, no-school days, term dates."
                done={events.some(e => e.ensembleIds.length === 0)}
                run={async () => { await seedSchoolCalendar(); return 'The school calendar is on the Hub calendar.'; }}
              />
              <SetupRow
                name="Choir and class sessions"
                note="Choir rehearsals and every academic class, for the whole year. Safe to press again: it only fills in what is missing."
                wait={noEvents ? 'Set up the whole season first.' : undefined}
                run={async () => {
                  const n = await seedExtraSchedule();
                  const r = await seedAcademicClasses();
                  return `Added ${n} choir and class sessions. Set up ${r.groups} class groups, enrolled ${r.enrolled} students, linked ${r.linked} sessions.`;
                }}
              />
              <SetupRow
                name="Academic class groups"
                note="A group with its own roster for each theory, history and vocal class."
                done={hasAcademic}
                run={async () => {
                  const r = await seedAcademicClasses();
                  return `Created ${r.groups} class groups, enrolled ${r.enrolled} students, linked ${r.linked} calendar sessions.`;
                }}
              />
              <SetupRow
                name="String master classes"
                note="One section for each string instrument, with its players in it."
                done={hasMaster}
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
            <button type="button" className="dir-btn dir-btn-ghost dir-btn-compact" onClick={() => setImporting('roster')}>Choose…</button>
          </Row>
          <Row name="Calendar" note="An .ics calendar file from another program.">
            <button type="button" className="dir-btn dir-btn-ghost dir-btn-compact" onClick={() => setImporting('calendar')}>Choose…</button>
          </Row>
          <Row
            name="Contacts"
            note="The private contacts file: student email, guardians and details. It only fills in contact info for students already on the roster."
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

function Row({ name, note, status, error, children }: {
  name: string; note: string; status?: string; error?: boolean; children: ReactNode;
}) {
  return (
    <div className="dir-setup-row">
      <div>
        <strong>{name}</strong>
        <p>{note}</p>
        {status && <p role={error ? 'alert' : 'status'} className={error ? 'dir-setup-error' : 'dir-setup-said'}>{status}</p>}
      </div>
      {children}
    </div>
  );
}

/** One set-up step. `done`: it is already there, so there is nothing to
 *  press. `wait`: what has to come first. */
function SetupRow({ name, note, done, wait, run }: {
  name: string; note: string; done?: boolean; wait?: string; run: () => Promise<string>;
}) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [said, setSaid] = useState('');

  async function go() {
    setState('busy');
    setSaid('');
    try {
      setSaid(await run());
      setState('done');
    } catch (e) {
      setSaid(e instanceof Error ? e.message : String(e));
      setState('error');
    }
  }

  // Mid-run the data arrives and `done` turns true before the step finishes;
  // the button keeps saying so until it has.
  const settled = state === 'done' || (done && state === 'idle');
  return (
    <Row name={name} note={note} status={said || (state === 'idle' && !done ? wait : undefined)} error={state === 'error'}>
      {settled ? <span className="dir-setup-done">Done</span> : (
        <button type="button" className="dir-btn dir-btn-ghost dir-btn-compact" onClick={go} disabled={state === 'busy' || !!wait} aria-label={`Set up: ${name}`}>
          {state === 'busy' ? 'Working…' : state === 'error' ? 'Try again' : 'Set up'}
        </button>
      )}
    </Row>
  );
}
