import { Pick } from '../../shared/Pick';
import { LineBox } from '../../shared/LineBox';
import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { instrumentChoices, newInstrument } from './instruments';

type Field = 'instrument' | 'doubles';
/** The open "new instrument" box, and what is typed in it. The form holds it so
 *  Save can say it was not added yet. */
export type AddingInstrument = { field: Field; text: string } | null;

/**
 * Instrument and Doubles on the Personnel form, both picked from one list
 * (#instrument-list). "New" adds to the list; the name is in it for everyone
 * once it is saved on a person, so the list needs no record of its own.
 */
export function InstrumentFields({ instrument, doubles, stored, roster, onInstrument, onDoubles, adding, onAdding }: {
  instrument: string;
  doubles: string[];
  /** What this person's record held when the form opened. */
  stored: string[];
  /** Every instrument and double on the roster. */
  roster: string[];
  onInstrument: (v: string) => void;
  onDoubles: (v: string[]) => void;
  adding: AddingInstrument;
  onAdding: (a: AddingInstrument) => void;
}) {
  const [added, setAdded] = useState<string[]>([]);
  const [said, setSaid] = useState<{ field: Field; text: string } | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const list = instrumentChoices([...roster, ...added], [...stored, instrument, ...doubles]);

  function close() {
    onAdding(null);
    opener.current?.focus();
  }
  function take(field: Field, name: string, had: boolean) {
    if (!had) setAdded(a => [...a, name]);
    if (field === 'instrument') onInstrument(name);
    else if (!doubles.includes(name)) onDoubles([...doubles, name]);
    setSaid({ field, text: had ? `${name} was already in the list, so it is chosen.` : `${name} is added and chosen.` });
    close();
  }
  const below = (field: Field) => (
    <>
      {adding?.field === field && (
        <NewInstrumentBox text={adding.text} list={list} onText={text => onAdding({ field, text })} onTake={(name, had) => take(field, name, had)} onCancel={close} />
      )}
      <span className="dir-field-hint" role="status">{said?.field === field && !adding ? said.text : ''}</span>
    </>
  );
  const plus = (field: Field) => (
    <button type="button" className="dir-tool-btn" aria-label={field === 'instrument' ? 'New instrument' : 'New instrument for Doubles'} aria-expanded={adding?.field === field}
      onClick={e => { opener.current = e.currentTarget; setSaid(null); onAdding(adding?.field === field ? null : { field, text: '' }); }}>
      <Plus size={14} aria-hidden /> New
    </button>
  );

  return (
    // One above the other at every width: side by side "Baritone Saxophone" is cut.
    <>
      <div className="dir-field">
        <label className="dir-label" htmlFor="pers-form-instrument">Instrument <span className="dir-label-hint">blank for staff</span></label>
        <div className="pf-pick">
          <Pick id="pers-form-instrument" className="dir-select" value={instrument} onChange={e => { setSaid(null); onInstrument(e.target.value); }}>
            <option value="">None (staff)</option>
            {list.map(x => <option key={x} value={x}>{x}</option>)}
          </Pick>
          {plus('instrument')}
        </div>
        {below('instrument')}
      </div>
      <div className="dir-field">
        <span className="dir-label">Doubles <span className="dir-label-hint">as many as they play</span></span>
        <div className="pf-pick">
          <details className="dir-group-picker">
            <summary className="dir-group-picker-summary" aria-label={`Doubles: ${doubles.join(', ') || 'none'}`}>
              <span className="dir-group-picker-names">{doubles.join(', ') || 'None'}</span>
            </summary>
            <div className="dir-group-picker-panel" role="group" aria-label="Doubles">
              <div className="dir-group-picker-list">
                {list.map(x => (
                  <label key={x} className="dir-group-picker-row tick-row">
                    <input type="checkbox" className="tick" checked={doubles.includes(x)}
                      onChange={() => onDoubles(doubles.includes(x) ? doubles.filter(d => d !== x) : [...doubles, x])} />
                    <span className="dir-group-picker-name">{x}</span>
                  </label>
                ))}
              </div>
            </div>
          </details>
          {plus('doubles')}
        </div>
        {below('doubles')}
      </div>
    </>
  );
}

const inView = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

function NewInstrumentBox({ text, list, onText, onTake, onCancel }: {
  text: string;
  list: string[];
  onText: (v: string) => void;
  onTake: (name: string, had: boolean) => void;
  onCancel: () => void;
}) {
  const [why, setWhy] = useState('');
  const [ask, setAsk] = useState<{ name: string; near: string[] } | null>(null);
  function add() {
    const r = newInstrument(text, list);
    setWhy('refused' in r ? r.refused : '');
    setAsk('near' in r ? r : null);
    if ('had' in r) onTake(r.name, r.had);
  }
  return (
    // Escape shuts this box, not the whole form: the form listens on document.
    <div className="pc-block pf-new" role="group" aria-label="New instrument"
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); onCancel(); } }}>
      {/* Add is beside the box: under it, a phone's keyboard hid it. */}
      <div className="pf-pick">
        <LineBox className="dir-input" aria-label="Name of the new instrument" placeholder="Instrument name" autoComplete="off" autoCapitalize="words" maxLength={60} autoFocus
          value={text} onChange={e => { setWhy(''); setAsk(null); onText(e.target.value); }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        {!ask && <button type="button" className="dir-tool-btn" onClick={add}>Add</button>}
      </div>
      {why && <span ref={inView} className="pc-field-err" role="alert">{why}</span>}
      {ask ? (
        <div role="alertdialog" aria-label="Did you mean one in the list?" className="pf-new">
          <p className="pc-confirm-ask">Did you mean {ask.near.join(' or ')}?</p>
          <div className="pc-row">
            {/* Focus on the first answer puts the phone's keyboard away, so the question shows. */}
            {ask.near.map((n, i) => <button key={n} type="button" autoFocus={i === 0} className="dir-tool-btn" onClick={() => onTake(n, true)}>Use {n}</button>)}
            <button type="button" className="dir-tool-btn" onClick={() => onTake(ask.name, false)}>No, add {ask.name}</button>
            <button type="button" className="dir-tool-btn" onClick={onCancel}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="pc-row">
          <button type="button" className="dir-tool-btn" onClick={onCancel}>Cancel</button>
        </div>
      )}
    </div>
  );
}
