import '../signups/signups.css';
import { Pick } from '../../shared/Pick';
import { LineBox } from '../../shared/LineBox';
import { useState } from 'react';
import { RichTextArea } from '../components/RichTextArea';
import type {
  Contract, ContractTemplate, ContractLineItem, Personnel, PositionCategory, RateBasis,
} from '../types';
import {
  CHAIR_POSITIONS, PODIUM_POSITIONS, STAFF_POSITIONS, LINE_ITEM_TYPES,
} from '../types';
import { parseCentsInput } from './contractMoney';
import { displayName } from '../../shared/personName';
import { useModalA11y } from '../../shared/useModalA11y';
import { whenQueued } from '../writeStatus';
import { useEvents } from '../hooks/useEvents';
import { addDays, todayStr, formatDate, formatTimeRange, keepTimes } from '../utils';
import { backdropClose } from '../../shared/backdropClose';
import { askToClose } from '../../shared/overlayBack';
import { formChanged } from '../schedule/formGuards';
import { contractCalls, contractReachNote } from './concertRoster';
import { deletedServiceIds } from './personnelOrder';
import { plainError } from '../../shared/plainError';

/**
 * Draft/edit one contract (#personnel) — the working document, editable only
 * while the lifecycle says Draft or Sent (the hook refuses anything past
 * that; firestore.rules refuses it server-side). Money is typed as dollars
 * and STORED as integer cents: `parseCentsInput` is the only door between
 * the text field and `*Cents`, and it rejects fractional cents outright.
 *
 * Choosing a template copies its prose into `termsText` and stamps
 * `templateId`/`templateVersion` — the copy is what freezes when the
 * contract is signed, so a template edited later never reaches this
 * contract. The prose keeps its {{tokens}} here; they resolve from the
 * structured fields at render/print time (contractTerms.ts), so the numbers
 * never live in two places.
 */

const POSITIONS_BY_CATEGORY: Record<PositionCategory, readonly string[]> = {
  chair: CHAIR_POSITIONS,
  podium: PODIUM_POSITIONS,
  staff: STAFF_POSITIONS,
};

const BASES: { value: RateBasis; label: string }[] = [
  { value: 'per-service', label: 'Per service' },
  { value: 'per-week',    label: 'Per week' },
  { value: 'hourly',      label: 'Hourly' },
  { value: 'flat',        label: 'Flat (one sum)' },
];

interface LineDraft {
  id: string;
  type: string;
  label: string;
  /** Dollars as typed; parsed to integer cents on save. */
  amount: string;
  basis: ContractLineItem['basis'];
  quantity: string;
}

interface FormState {
  category: PositionCategory;
  position: string;
  section: string;
  seat: string;
  season: string;
  startDate: string;
  endDate: string;
  /** Named services (CalendarEvent ids). Empty = a season contract. */
  eventIds: string[];
  baseRate: string;
  baseRateBasis: RateBasis;
  baseRateQuantity: string;
  lineItems: LineDraft[];
  termsText: string;
  templateId: string;
  templateVersion?: number;
}

let lineSeq = 0;
const newLineId = () => `li-${Date.now().toString(36)}-${++lineSeq}`;

/** Dollars for the input from stored cents — plain "150" / "82.50", no $ or commas. */
function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(/\.00$/, '');
}

function stateFrom(contract: Contract | null, person: Personnel): FormState {
  if (!contract) {
    return {
      category: person.instrument ? 'chair' : 'staff',
      position: '',
      section: person.section ?? '',
      seat: person.seat != null ? String(person.seat) : '',
      season: '',
      startDate: '',
      endDate: '',
      eventIds: [],
      baseRate: '',
      baseRateBasis: 'per-service',
      baseRateQuantity: '',
      lineItems: [],
      termsText: '',
      templateId: '',
    };
  }
  return {
    category: contract.category,
    position: contract.position,
    section: contract.section ?? '',
    seat: contract.seat != null ? String(contract.seat) : '',
    season: contract.season ?? '',
    startDate: contract.startDate ?? '',
    endDate: contract.endDate ?? '',
    eventIds: contract.eventIds ?? [],
    baseRate: centsToInput(contract.baseRateCents),
    baseRateBasis: contract.baseRateBasis,
    baseRateQuantity: contract.baseRateQuantity != null ? String(contract.baseRateQuantity) : '',
    lineItems: (contract.lineItems ?? []).map(li => ({
      id: li.id,
      type: li.type,
      label: li.label ?? '',
      amount: centsToInput(li.amountCents),
      basis: li.basis,
      quantity: li.quantity != null ? String(li.quantity) : '',
    })),
    termsText: contract.termsText ?? '',
    templateId: contract.templateId ?? '',
    templateVersion: contract.templateVersion,
  };
}

export type ContractDraftData = Omit<Contract,
  'id' | 'status' | 'signature' | 'signedAt' | 'countersignedBy' | 'countersignedAt'
  | 'recordedBy' | 'createdBy' | 'sentAt' | 'sentBy' | 'voidedAt' | 'voidedBy'
  | 'createdAt' | 'updatedAt' | 'updatedBy' | 'updatedByRole'>;

/** Collapse the draft to the stored shape, or an error string. */
function normalize(form: FormState, person: Personnel): ContractDraftData | string {
  if (!form.position.trim()) return 'A contract needs a position.';
  const baseRateCents = parseCentsInput(form.baseRate);
  if (baseRateCents == null) return 'Base rate must be a dollar amount in whole cents, e.g. 150 or 82.50.';
  // The rules refuse a fee below zero too (contractShapeOk).
  if (form.baseRate.trim().startsWith('-')) return 'Base rate cannot be below zero. Type the amount without a minus sign.';
  const quantity = form.baseRateQuantity.trim();
  if (quantity && !/^\d+$/.test(quantity)) return 'Expected calls / weeks / hours must be a whole number.';
  const lineItems: ContractLineItem[] = [];
  for (const li of form.lineItems) {
    const amountCents = parseCentsInput(li.amount);
    if (amountCents == null) return `“${li.type}” line: amount must be a dollar amount in whole cents.`;
    const q = li.quantity.trim();
    const perUnit = li.basis !== 'one-time' && li.basis !== 'flat';
    // A per-unit amount with no count has no total, and would count as $0 owed.
    if (perUnit && !q) return `“${li.type}” line: fill in How many, or make it One-time.`;
    if (q && !/^\d+$/.test(q)) return `“${li.type}” line: How many must be a whole number.`;
    lineItems.push({
      id: li.id,
      type: li.type,
      label: li.label.trim(),
      amountCents,
      basis: li.basis,
      ...(perUnit ? { quantity: Number(q) } : {}),
    });
  }
  const seatNum = /^\d+$/.test(form.seat.trim()) ? Number(form.seat.trim()) : undefined;
  return {
    personnelId: person.id,
    personnelName: person.name,
    category: form.category,
    position: form.position.trim(),
    section: form.category === 'chair' ? form.section.trim() : '',
    season: form.season.trim(),
    startDate: form.startDate,
    endDate: form.endDate,
    eventIds: form.eventIds,
    baseRateCents,
    baseRateBasis: form.baseRateBasis,
    lineItems,
    termsText: form.termsText,
    ...(form.category === 'chair' && seatNum && seatNum >= 1 ? { seat: seatNum } : {}),
    ...(form.baseRateBasis !== 'flat' && quantity ? { baseRateQuantity: Number(quantity) } : {}),
    ...(form.templateId ? { templateId: form.templateId } : {}),
    ...(form.templateVersion != null ? { templateVersion: form.templateVersion } : {}),
  };
}

interface Props {
  person: Personnel;
  /** null = new Draft; otherwise an existing Draft/Sent contract to edit. */
  contract: Contract | null;
  templates: ContractTemplate[];
  onSave: (data: ContractDraftData) => Promise<void>;
  onClose: () => void;
}

export function ContractForm({ person, contract, templates, onSave, onClose }: Props) {
  const panelRef = useModalA11y<HTMLDivElement>(() => leave(), true, { closeOnBack: true });
  const [form, setForm] = useState<FormState>(() => stateFrom(contract, person));
  const [opened] = useState(form);
  /** Typed words are asked about before they go, as in New Event. A save still closes at once. */
  const typed = formChanged(form, opened);
  function leave() { askToClose(typed, onClose); }
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  function set<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm(f => ({ ...f, [k]: v }));
  }
  function setLine(i: number, patch: Partial<LineDraft>) {
    setForm(f => ({ ...f, lineItems: f.lineItems.map((li, n) => (n === i ? { ...li, ...patch } : li)) }));
  }

  /** A template picked over text that is not that template's: it asks first. */
  const [replacing, setReplacing] = useState<ContractTemplate | null>(null);
  function applyTemplate(id: string, sure = false) {
    const t = templates.find(x => x.id === id);
    if (!t) return;
    if (!sure && form.termsText.trim() && form.termsText !== templates.find(x => x.id === form.templateId)?.bodyText) {
      setReplacing(t);
      return;
    }
    setReplacing(null);
    setForm(f => ({ ...f, termsText: t.bodyText, templateId: t.id, templateVersion: t.version }));
  }

  async function handleSave() {
    const data = normalize(form, person);
    if (typeof data === 'string') { setSaveError(data); return; }
    setSaving(true);
    setSaveError('');
    try {
      await whenQueued(onSave(data));
      onClose();
    } catch (e) {
      setSaving(false);
      setSaveError(plainError(e, 'Could not save. Try again.'));
    }
  }

  // The services this contract can name: called, not cancelled, a year ahead
  // and a month back. Anything already named stays listed even if it has
  // fallen out of that window, so opening an old contract never drops one.
  // The whole calendar is read (the Personnel screen behind this form holds
  // the same listener), so the reach note below can see every date.
  const today = todayStr();
  const { events, loading: eventsLoading } = useEvents();
  const from = addDays(today, -30), to = addDays(today, 400);
  const services = events.filter(e => e.status !== 'Cancelled' && e.ensembleIds.length > 0 && e.date >= from && e.date <= to || form.eventIds.includes(e.id));
  // Ids this contract names whose event was deleted: listed so they can be
  // unticked, and only once the calendar has loaded.
  const deleted = deletedServiceIds(form.eventIds, events, eventsLoading);
  // Does this draft call its player to anything (#reach)? Asked of the form as
  // it stands, so ticking a service clears it. A warning; Save still works.
  const asItStands = {
    ...contract, personnelId: person.id, status: contract?.status ?? 'Draft',
    eventIds: form.eventIds, startDate: form.startDate, endDate: form.endDate,
  } as Contract;
  const reach = !eventsLoading && contractReachNote(asItStands, events);
  /** How many calls "Every call in these dates" is today: fewer than the ticks gave when rehearsals fall before From. */
  const inDates = contractCalls({ ...asItStands, status: 'Draft', eventIds: [] }, events).filter(e => e.status !== 'Cancelled').length;
  /** No list, and an "expected #" that was following the ticks goes blank rather than keep their count. */
  const everyCall = () => setForm(f => ({ ...f, eventIds: [],
    baseRateQuantity: f.eventIds.length && f.baseRateBasis === 'per-service' && f.baseRateQuantity === String(f.eventIds.length) ? '' : f.baseRateQuantity }));
  function toggleService(id: string) {
    setForm(f => {
      const eventIds = f.eventIds.includes(id) ? f.eventIds.filter(x => x !== id) : [...f.eventIds, id];
      // Keep "expected #" in step with the picker unless the director typed their own number.
      const follows = f.baseRateBasis === 'per-service' && (f.baseRateQuantity === '' || f.baseRateQuantity === String(f.eventIds.length));
      return { ...f, eventIds, baseRateQuantity: follows && eventIds.length ? String(eventIds.length) : f.baseRateQuantity };
    });
  }

  const knownPositions = POSITIONS_BY_CATEGORY[form.category];
  const templateChoices = templates; // all categories — the tag says which it's written for

  return (
    <div className="dir-drawer-overlay" data-typed={typed ? '1' : undefined} {...backdropClose(leave)}>
      <div className="dir-drawer" ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={contract ? 'Edit contract' : 'New contract'}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">{contract ? 'Edit contract' : `New contract, ${displayName(person.name)}`}</span>
          <button className="dir-drawer-close" aria-label="Close" onClick={leave}>×</button>
        </div>
        <div className="dir-drawer-body">
          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Engaged as</label>
              <Pick className="dir-select" value={form.category} onChange={e => set('category', e.target.value as PositionCategory)}>
                <option value="chair">Player (chair)</option>
                <option value="podium">Podium</option>
                <option value="staff">Staff</option>
              </Pick>
            </div>
            <div className="dir-field">
              <label className="dir-label">Position *</label>
              <input
                className="dir-input"
                list="dir-contract-positions"
                value={form.position}
                onChange={e => set('position', e.target.value)}
                placeholder={form.category === 'chair' ? 'e.g. Principal' : form.category === 'podium' ? 'e.g. Conductor' : 'e.g. Librarian'}
              />
              <datalist id="dir-contract-positions">
                {knownPositions.map(p => <option key={p} value={p} />)}
              </datalist>
            </div>
          </div>

          {form.category === 'chair' && (
            <div className="dir-field-row">
              <div className="dir-field">
                <label className="dir-label">Section</label>
                <LineBox className="dir-input" value={form.section} onChange={e => set('section', e.target.value)} placeholder="e.g. Violin I" />
              </div>
              <div className="dir-field">
                <label className="dir-label">Chair <span className="dir-label-hint">1 = principal</span></label>
                <input className="dir-input" inputMode="numeric" value={form.seat} onChange={e => set('seat', e.target.value)} placeholder="optional" />
              </div>
            </div>
          )}

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Season</label>
              <LineBox className="dir-input" value={form.season} onChange={e => set('season', e.target.value)} placeholder="e.g. 2026-27" />
            </div>
          </div>
          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">From</label>
              <input className="dir-input" type="date" value={form.startDate} onChange={e => set('startDate', e.target.value)} />
            </div>
            <div className="dir-field">
              <label className="dir-label">Through</label>
              <input className="dir-input" type="date" value={form.endDate} onChange={e => set('endDate', e.target.value)} />
            </div>
          </div>

          {services.length + deleted.length > 0 && (
            <div className="dir-field">
              <label className="dir-label">Calls <span className="dir-label-hint">tick the ones this contract covers</span></label>
              <div className="pers-services" role="group" aria-label="Calls this contract covers">
                {/* No list is stored for this one (#select-all): none ticked already means every call in the dates, and a list
                    of today's calls would miss the ones added later. With no ensemble, none ticked calls them to nothing. */}
                {!!contract?.ensembleIds?.length && (
                  <label className="pers-service tick-row">
                    <input type="checkbox" className="tick" checked={form.eventIds.length === 0} onChange={everyCall} />
                    <span><b>Every call in these dates</b>, now and later ({inDates} today). A rehearsal before From is not in it.</span>
                  </label>
                )}
                {services.map(e => (
                  <label key={e.id} className="pers-service tick-row">
                    <input type="checkbox" className="tick" checked={form.eventIds.includes(e.id)} onChange={() => toggleService(e.id)} />
                    <span>
                      {keepTimes([formatDate(e.date, { weekday: 'short', month: 'short', day: 'numeric' }), formatTimeRange(e.startTime, e.endTime), e.title || e.type].filter(Boolean).join(' · '))}
                    </span>
                  </label>
                ))}
                {deleted.map(id => (
                  <label key={id} className="pers-service tick-row">
                    <input type="checkbox" className="tick" checked onChange={() => toggleService(id)} />
                    <span>(deleted event)</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {reach && (
            <div role="note" style={{
              margin: '0 0 12px', padding: '8px 10px', borderRadius: 'var(--dir-radius-sm)',
              background: 'var(--dir-late-bg)', border: '1px solid var(--dir-late)', color: 'var(--dir-text)', fontSize: 13,
            }}>{reach}</div>
          )}

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Base rate ($) *</label>
              <input className="dir-input" inputMode="decimal" value={form.baseRate} onChange={e => set('baseRate', e.target.value)} placeholder="e.g. 82.50" />
            </div>
            <div className="dir-field">
              <label className="dir-label">Basis</label>
              <Pick className="dir-select" value={form.baseRateBasis} onChange={e => set('baseRateBasis', e.target.value as RateBasis)}>
                {BASES.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
              </Pick>
            </div>
            {form.baseRateBasis !== 'flat' && (
              <div className="dir-field">
                <label className="dir-label">Expected # <span className="dir-label-hint">calls/weeks/hours</span></label>
                <input className="dir-input" inputMode="numeric" value={form.baseRateQuantity} onChange={e => set('baseRateQuantity', e.target.value)} placeholder="e.g. 40" />
              </div>
            )}
          </div>

          <div className="dir-field">
            <label className="dir-label">Additional amounts <span className="dir-label-hint">cartage, doubling, per diem, deductions</span></label>
            {form.lineItems.map((li, i) => (
              <div key={li.id} className="dir-contract-line-edit">
                <div className="dir-signup-qedit-row">
                  <Pick className="dir-select" aria-label="Kind of amount" value={li.type} onChange={e => setLine(i, { type: e.target.value })}>
                    {LINE_ITEM_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </Pick>
                  <LineBox className="dir-input" aria-label="What for, for example Harp cartage" value={li.label} onChange={e => setLine(i, { label: e.target.value })} placeholder="What for" />
                </div>
                <div className="dir-signup-qedit-row">
                  <input className="dir-input" inputMode="decimal" aria-label="Dollar amount, negative for a deduction" value={li.amount} onChange={e => setLine(i, { amount: e.target.value })} placeholder="$ amount" />
                  <Pick className="dir-select" aria-label="Paid how often" value={li.basis} onChange={e => setLine(i, { basis: e.target.value as LineDraft['basis'] })}>
                    <option value="one-time">One-time</option>
                    <option value="per-service">Per service</option>
                    <option value="per-week">Per week</option>
                    <option value="hourly">Hourly</option>
                  </Pick>
                  {li.basis !== 'one-time' && li.basis !== 'flat' && (
                    <input className="dir-input" inputMode="numeric" aria-label="How many" value={li.quantity} onChange={e => setLine(i, { quantity: e.target.value })} placeholder="How many" style={{ maxWidth: 100 }} />
                  )}
                  <button className="dir-tool-btn" onClick={() => setForm(f => ({ ...f, lineItems: f.lineItems.filter((_, n) => n !== i) }))}>
                    Remove
                  </button>
                </div>
              </div>
            ))}
            <button
              className="dir-tool-btn"
              onClick={() => setForm(f => ({
                ...f,
                lineItems: [...f.lineItems, { id: newLineId(), type: 'Cartage', label: '', amount: '', basis: 'one-time', quantity: '' }],
              }))}
            >
              + Add line item
            </button>
          </div>

          <div className="dir-field">
            <label className="dir-label">Agreement text <span className="dir-label-hint">frozen once signed</span></label>
            {replacing && (
              <div className="dir-signup-qedit-row" style={{ marginBottom: 6 }}>
                <span className="dir-field-hint">Replace the agreement text below with “{replacing.name}”? What is typed there now is lost.</span>
                <button className="dir-btn dir-btn-primary" onClick={() => applyTemplate(replacing.id, true)}>Replace it</button>
                <button className="dir-tool-btn" onClick={() => setReplacing(null)}>Cancel</button>
              </div>
            )}
            {templateChoices.length > 0 && (
              <Pick
                className="dir-select"
                value=""
                onChange={e => { if (e.target.value) applyTemplate(e.target.value); e.target.value = ''; }}
                style={{ marginBottom: 6 }}
              >
                <option value="">Insert from template…</option>
                {templateChoices.map(t => (
                  <option key={t.id} value={t.id}>{t.name} (v{t.version})</option>
                ))}
              </Pick>
            )}
            <RichTextArea
              className="dir-input dir-tmpl-body"
              rows={8}
              value={form.termsText}
              onChange={v => set('termsText', v)}
              placeholder="The agreement prose this person signs. Insert a template above, or write it here. {{placeholders}} fill in from the fields on this form."
            />
            {form.templateId && (
              <p className="dir-field-hint">
                From “{templates.find(t => t.id === form.templateId)?.name ?? 'a deleted template'}”
                {form.templateVersion != null ? ` v${form.templateVersion}` : ''}. This contract keeps its own copy.
              </p>
            )}
          </div>

        </div>
        {saveError && (
          <div style={{ padding: '4px 16px 0', fontSize: 13, color: 'var(--dir-danger)' }}>{saveError}</div>
        )}
        <div className="dir-drawer-footer">
          <button className="dir-btn dir-btn-ghost" onClick={leave}>Cancel</button>
          <button className="dir-btn dir-btn-primary" onClick={handleSave} disabled={saving || !form.position.trim() || !form.baseRate.trim()}>
            {saving ? 'Saving…' : contract ? 'Save' : 'Save draft'}
          </button>
        </div>
      </div>
    </div>
  );
}
