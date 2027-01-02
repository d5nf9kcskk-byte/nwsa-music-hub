import { Pick } from '../../shared/Pick';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { db } from '../firebase';
import { currentDirectorName, currentDirectorRole } from '../currentDirector';
import { trackWrite } from '../writeStatus';
import { useModalA11y } from '../../shared/useModalA11y';
import { backdropClose } from '../../shared/backdropClose';
import { looksBinary } from '../roster/rosterCsv';
import { formatDate, musicEnsembles } from '../utils';
import type { CalendarEvent, Ensemble } from '../types';
import { draftContractFor, planPersonnelImport, type HeldPerson } from './importPlan';
import { writeImport } from './importWrite';
import { formatCents } from './contractMoney';
import { usableEmail } from './concertRoster';
import { GrowTextarea } from '../../shared/GrowTextarea';
import { EmailText } from '../../shared/EmailText';
import { plainError } from '../../shared/plainError';

/**
 * Bring a spreadsheet of players in (#personnel): personnel doc, private
 * contact doc, and a Draft contract for the picked concert for every row
 * that has a fee. Paste or
 * choose a file, read the preview, then import. What is refused and why is
 * importPlan.ts's job; this file only shows it and writes the plan.
 *
 * Writes go in batches of 150 people (three docs each, under the 500-write
 * cap) so 85 players are one round trip, not 255.
 */

interface Props {
  ensembles: Ensemble[];
  /** Coming concerts, soonest first: a fee drafts a contract for the one picked. */
  concerts: CalendarEvent[];
  existingNames: string[];
  /** What the Hub holds about the roster: rows that say otherwise are counted,
   *  and an Instrument cell joins one of these sections. */
  held?: HeldPerson[];
  onClose: () => void;
}

export function PersonnelImport({ ensembles, concerts, existingNames, held, onClose }: Props) {
  const panelRef = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  const choices = musicEnsembles(ensembles);
  const [text, setText] = useState('');
  const [ensembleId, setEnsembleId] = useState(choices[0]?.id ?? '');
  const [concertId, setConcertId] = useState(concerts[0]?.id ?? '');
  const concert = concerts.find(c => c.id === concertId) ?? null;
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  // The answer to Import is drawn below the form; bring it into view.
  const statusRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (done || error) statusRef.current?.scrollIntoView({ block: 'nearest' }); }, [done, error]);

  const plan = useMemo(() => (text.trim() && !looksBinary(text) ? planPersonnelImport(text, existingNames, held) : null), [text, existingNames, held]);
  const fees = plan?.people.filter(p => p.feeCents != null).length ?? 0;
  const drafts = plan?.people.filter(p => draftContractFor(p, concert)).length ?? 0;

  async function readFile(f: File | undefined) {
    if (!f) return;
    const t = await f.text();
    if (!t.trim()) { setError('That file is empty. Choose another one.'); return; }
    if (looksBinary(t)) { setError('That looks like an Excel or Numbers file. Export it as CSV first.'); return; }
    setError('');
    setText(t);
  }

  async function run() {
    if (!plan || plan.refused || plan.people.length === 0) return;
    if (!db) { setError('Importing needs a connection to the database.'); return; }
    const dbRef = db;
    setBusy(true);
    setError('');
    const stamp = { updatedAt: Date.now(), updatedBy: currentDirectorName(), updatedByRole: currentDirectorRole() };
    try {
      await writeImport(dbRef, plan.people, ensembleId, concert, stamp, async batch => {
        // trackWrite tells the tray of a failure and goes on: here it stops, or the rest would read as imported.
        if (!await trackWrite('Roster import', () => batch.commit().then(() => true))) throw new TypeError('not saved');
      });
      const n = plan.people.length;
      const rosterOnly = n - drafts;
      setDone(`Imported ${n} ${n === 1 ? 'person' : 'people'}${drafts ? ` and ${drafts} draft ${drafts === 1 ? 'contract' : 'contracts'}` : ''}.`
        + (rosterOnly === 0 ? ''
          : !concert ? ' No concert was picked, so they are on the roster only. “Whole roster” lists them.'
          : ` ${rosterOnly} with no draft contract (no fee, or archived) ${rosterOnly === 1 ? 'is' : 'are'} on the roster only, on no concert yet. “Whole roster” lists them.`));
      setText('');
    } catch (e) {
      setError(plainError(e, 'The import stopped. Press Import again: anyone already added is left out.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer" ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Import a spreadsheet">
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">Import a spreadsheet</span>
          <button className="dir-drawer-close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="dir-drawer-body">
          <p className="dir-field-hint">
            A CSV file with a heading row. Never put a Social Security, tax id or bank number in it: those are refused.
          </p>
          <details className="dir-tmpl-tokens">
            <summary>Which columns it reads</summary>
            <p className="dir-field-hint">
              Name (or First and Last), Goes by, Instrument, Doubles, Section, Seat (or Part/Seat), Status (“sub”,
              “archived”), Email, Phone, Emergency contact, Emergency phone, Address, Pay method, Zelle / Venmo / PayPal /
              Handle, W-9, Position, Fee (or Payment), Services. Any other column is kept as a note on the player’s card;
              the preview says how each heading was read.
            </p>
            <p className="dir-field-hint">
              A Fee makes a Draft contract for the concert picked below: per service when Services is given, otherwise one
              flat sum. It calls them to that concert and its rehearsals, not to every service.
            </p>
          </details>
          {choices.length > 0 && (
            <div className="dir-field">
              <label className="dir-label" htmlFor="pers-import-ens">Add them all to</label>
              <Pick id="pers-import-ens" className="dir-select" value={ensembleId} onChange={e => setEnsembleId(e.target.value)}>
                <option value="">Not yet</option>
                {choices.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </Pick>
            </div>
          )}
          <div className="dir-field">
            <label className="dir-label" htmlFor="pers-import-concert">Fees are for</label>
            <Pick id="pers-import-concert" className="dir-select" value={concertId} onChange={e => setConcertId(e.target.value)}>
              <option value="">No concert: make no contracts</option>
              {concerts.map(c => <option key={c.id} value={c.id}>{c.title || 'Concert'} · {formatDate(c.date, { month: 'short', day: 'numeric' })}</option>)}
            </Pick>
          </div>
          <div className="dir-field">
            <label className="dir-tool-btn" style={{ display: 'inline-flex', alignSelf: 'flex-start' }}>
              <Upload size={14} /> Choose a CSV file
              <input type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={e => void readFile(e.target.files?.[0])} />
            </label>
          </div>
          <div className="dir-field">
            <label className="dir-label" htmlFor="pers-import-text">…or paste it here</label>
            <GrowTextarea id="pers-import-text" className="dir-input" rows={6} value={text} onChange={e => setText(e.target.value)} placeholder={'Name,Instrument,Seat,Email,Fee,Services\nRania Khoury,Flute,1,rania@example.org,110,4'} />
          </div>

          {plan?.refused && <p className="pers-import-refused" role="alert">{plan.refused}</p>}
          {plan && !plan.refused && (
            <div className="pers-import-preview">
              <p><strong>{plan.people.length}</strong> to add{drafts > 0 && <> · <strong>{drafts}</strong> draft contracts</>}{plan.skipped.length > 0 && <> · <strong>{plan.skipped.length}</strong> left out</>}{plan.differ ? <> · <strong>{plan.differ}</strong> {plan.differ === 1 ? 'roster row differs' : 'roster rows differ'} from the Hub</> : null}</p>
              {plan.headings.length > 0 && <p className="dir-field-hint">Headings: {plan.headings.join('\u00a0· ')}</p>}
              <ul style={{ maxHeight: 280, overflowY: 'auto' }} aria-label="Everyone to add, as they will be stored">
                {plan.people.map(p => (
                  <li key={p.name}>
                    <strong>{p.name}</strong>
                    {'\u00a0· '}<EmailText>{[
                      p.section || 'no section',
                      p.seat ? `Chair ${p.seat}` : null,
                      p.status === 'SubList' ? 'Sub list' : p.status === 'Inactive' ? 'Archived' : null,
                      p.email ? (usableEmail(p.email) ? p.email : `${p.email} (not an email address, so no invitation can go out)`) : 'no email',
                      p.feeCents != null ? `${formatCents(p.feeCents)}${p.services ? ` × ${p.services}` : ''}` : 'no fee',
                    ].filter(Boolean).join('\u00a0· ')}</EmailText>
                  </li>
                ))}
              </ul>
              {fees > 0 && !concert && <p className="dir-field-hint">{fees} {fees === 1 ? 'row has a fee' : 'rows have a fee'}, but no concert is picked, so no contracts are made.</p>}
              {[...plan.skipped, ...plan.notes].map(n => <p key={n} className="dir-field-hint">{n}</p>)}
            </div>
          )}
          <div ref={statusRef}>
            {done && <p role="status">{done}</p>}
            {error && <p className="pers-import-refused" role="alert">{error}</p>}
          </div>
        </div>
        <div className="dir-drawer-footer">
          <button className="dir-btn dir-btn-ghost" onClick={onClose}>{done ? 'Close' : 'Cancel'}</button>
          <button className="dir-btn dir-btn-primary" disabled={busy || !plan || Boolean(plan.refused) || plan.people.length === 0} onClick={() => void run()}>
            {busy ? 'Importing…' : `Import ${plan && !plan.refused ? plan.people.length : ''}`.trim()}
          </button>
        </div>
      </div>
    </div>
  );
}
