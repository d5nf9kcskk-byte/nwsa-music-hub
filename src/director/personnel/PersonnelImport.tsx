import { useMemo, useState } from 'react';
import { Upload } from 'lucide-react';
import { db } from '../firebase';
import { currentDirectorName, currentDirectorRole } from '../currentDirector';
import { trackWrite } from '../writeStatus';
import { useModalA11y } from '../../shared/useModalA11y';
import { backdropClose } from '../../shared/backdropClose';
import { looksBinary } from '../roster/rosterCsv';
import { formatDate, musicEnsembles } from '../utils';
import type { CalendarEvent, Ensemble } from '../types';
import { planPersonnelImport } from './importPlan';
import { writeImport } from './importWrite';
import { formatCents } from './contractMoney';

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
  onClose: () => void;
}

export function PersonnelImport({ ensembles, concerts, existingNames, onClose }: Props) {
  const panelRef = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  const choices = musicEnsembles(ensembles);
  const [text, setText] = useState('');
  const [ensembleId, setEnsembleId] = useState(choices[0]?.id ?? '');
  const [concertId, setConcertId] = useState(concerts[0]?.id ?? '');
  const concert = concerts.find(c => c.id === concertId) ?? null;
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [error, setError] = useState('');

  const plan = useMemo(() => (text.trim() && !looksBinary(text) ? planPersonnelImport(text, existingNames) : null), [text, existingNames]);
  const fees = plan?.people.filter(p => p.feeCents != null).length ?? 0;
  const drafts = concert ? fees : 0;

  async function readFile(f: File | undefined) {
    if (!f) return;
    const t = await f.text();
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
      await writeImport(dbRef, plan.people, ensembleId, concert, stamp, batch => trackWrite('Roster import', () => batch.commit()));
      setDone(`Imported ${plan.people.length} ${plan.people.length === 1 ? 'person' : 'people'}${drafts ? ` and ${drafts} draft contracts` : ''}.`);
      setText('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed, nothing more was written.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer" ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Import players">
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">Import players</span>
          <button className="dir-drawer-close" onClick={onClose}>×</button>
        </div>
        <div className="dir-drawer-body">
          <p className="dir-field-hint">
            A CSV with a heading row. Recognized: Name (or First and Last), Instrument, Section, Seat, Status (“sub”),
            Email, Phone, Address, Pay method, Zelle / Venmo / PayPal / Handle, W-9, Position, Fee, Services. Any other
            column is kept as a note. A Fee makes a Draft contract for the concert picked below: per service when Services is
            given, otherwise one flat sum. It calls them to that concert and its rehearsals, not to every service.
            Never put a Social Security, tax id or bank number in the file: those are refused.
          </p>
          {choices.length > 0 && (
            <div className="dir-field">
              <label className="dir-label">Put everyone in</label>
              <select className="dir-select" value={ensembleId} onChange={e => setEnsembleId(e.target.value)}>
                <option value="">No ensemble yet</option>
                {choices.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
          )}
          <div className="dir-field">
            <label className="dir-label" htmlFor="pers-import-concert">Fees are for</label>
            <select id="pers-import-concert" className="dir-select" value={concertId} onChange={e => setConcertId(e.target.value)}>
              <option value="">No concert: make no contracts</option>
              {concerts.map(c => <option key={c.id} value={c.id}>{c.title || 'Concert'} · {formatDate(c.date, { month: 'short', day: 'numeric' })}</option>)}
            </select>
          </div>
          <div className="dir-field">
            <label className="dir-tool-btn" style={{ display: 'inline-flex' }}>
              <Upload size={14} /> Choose a CSV file
              <input type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={e => void readFile(e.target.files?.[0])} />
            </label>
          </div>
          <div className="dir-field">
            <label className="dir-label" htmlFor="pers-import-text">…or paste it here</label>
            <textarea id="pers-import-text" className="dir-input" rows={6} value={text} onChange={e => setText(e.target.value)} placeholder={'Name,Instrument,Seat,Email,Fee,Services\nRania Khoury,Flute,1,rania@example.org,110,4'} />
          </div>

          {plan?.refused && <p className="pers-import-refused" role="alert">{plan.refused}</p>}
          {plan && !plan.refused && (
            <div className="pers-import-preview">
              <p><strong>{plan.people.length}</strong> to add{drafts > 0 && <> · <strong>{drafts}</strong> draft contracts</>}{plan.skipped.length > 0 && <> · <strong>{plan.skipped.length}</strong> left out</>}</p>
              <ul>
                {plan.people.slice(0, 8).map(p => (
                  <li key={p.name}>{p.name} · {[p.instrument, p.seat ? `Seat ${p.seat}` : null, p.status === 'SubList' ? 'Sub list' : null, p.feeCents != null ? `${formatCents(p.feeCents)}${p.services ? ` × ${p.services}` : ''}` : null].filter(Boolean).join(' · ')}</li>
                ))}
                {plan.people.length > 8 && <li>…and {plan.people.length - 8} more</li>}
              </ul>
              {fees > 0 && !concert && <p className="dir-field-hint">{fees} {fees === 1 ? 'row has a fee' : 'rows have a fee'}, but no concert is picked, so no contracts are made.</p>}
              {[...plan.skipped, ...plan.notes].map(n => <p key={n} className="dir-field-hint">{n}</p>)}
            </div>
          )}
          {done && <p role="status">{done}</p>}
          {error && <p className="pers-import-refused" role="alert">{error}</p>}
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
