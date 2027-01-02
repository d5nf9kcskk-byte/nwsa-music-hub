import { Pick } from '../../shared/Pick';
import { LineBox } from '../../shared/LineBox';
import { useRef, useState, type SyntheticEvent } from 'react';
import { RichTextArea } from '../components/RichTextArea';
import { NotesText } from '../../public/components/NotesText';
import { FileText, Trash2 } from 'lucide-react';
import type { Contract, ContractTemplate, PositionCategory } from '../types';
import { CONTRACT_TOKENS, STARTER_TEMPLATES, resolveContractTokens } from './contractTerms';
import { useModalA11y } from '../../shared/useModalA11y';
import { whenQueued } from '../writeStatus';
import { backdropClose } from '../../shared/backdropClose';
import { askToClose } from '../../shared/overlayBack';
import { formChanged } from '../schedule/formGuards';
import { ORG } from '../../org';
import { plainError } from '../../shared/plainError';

/**
 * Editor for the reusable agreement prose (#personnel — `contractTemplates`).
 * A template is a named body of {{token}}-bearing text plus the category it
 * is written for; contracts are issued FROM one and freeze a copy, so
 * everything here is safely editable at any time — the one subtlety is that
 * saving a text change bumps `version` (the hook's job), which is the number
 * stamped onto contracts as provenance.
 *
 * Ships with neutral STARTER prose only (contractTerms.ts): a real AS
 * agreement as the demo template was considered and declined as too
 * invasive, and real language pastes over `bodyText` later with no schema
 * change.
 */

const CATEGORY_LABEL: Record<PositionCategory, string> = {
  chair: 'Players (chair)',
  podium: 'Podium',
  staff: 'Staff',
};

/** The made-up contract the editor fills placeholders from, so a template
 *  can be read the way a player will read it. */
const SAMPLE: Parameters<typeof resolveContractTokens>[1] = {
  personnelName: 'Player, Sample', position: 'Section', section: 'Violin I', seat: 4,
  season: '2026-27', startDate: '2027-01-04', endDate: '2027-01-09',
  baseRateCents: 15000, baseRateBasis: 'per-service', baseRateQuantity: 4, lineItems: [],
};

interface Draft {
  name: string;
  category: PositionCategory;
  bodyText: string;
}

interface Props {
  templates: ContractTemplate[];
  /** Unsigned contracts with no agreement text (`needsAgreement`). */
  needing: Pick<Contract, 'category'>[];
  /** Copies a template onto every one of `needing` in its category. */
  onAttach: (t: ContractTemplate) => void;
  onAdd: (data: Draft) => Promise<string | undefined>;
  onUpdate: (id: string, data: Draft) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}

export function ContractTemplatesView({ templates, needing, onAttach, onAdd, onUpdate, onDelete, onClose }: Props) {
  const panelRef = useModalA11y<HTMLDivElement>(() => leave(onClose), true, { closeOnBack: true });
  // null = list; 'new' opens the starter picker; a template id opens its editor.
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>({ name: '', category: 'chair', bodyText: '' });
  const [opened, setOpened] = useState(draft); // what the editor opened with
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [attached, setAttached] = useState('');
  /** Where the cursor last sat in the agreement text; null = never in it. */
  const caret = useRef<number | null>(null);
  function trackCaret(e: SyntheticEvent) {
    if (e.target instanceof HTMLTextAreaElement) caret.current = e.target.selectionStart;
  }
  function insertToken(token: string) {
    const at = Math.min(caret.current ?? draft.bodyText.length, draft.bodyText.length);
    caret.current = at + token.length;
    setDraft(d => ({ ...d, bodyText: d.bodyText.slice(0, at) + token + d.bodyText.slice(at) }));
  }

  const current = editing !== null && editing !== 'new'
    ? templates.find(t => t.id === editing) ?? null
    : null;

  function start(id: string, from: Draft) {
    setDraft(from);
    setOpened(from);
    setEditing(id);
    setSaveError('');
    setConfirmDelete(false);
    caret.current = null;
  }

  const openEditor = (t: ContractTemplate) => start(t.id, { name: t.name, category: t.category, bodyText: t.bodyText });
  const startFrom = (starter: Pick<ContractTemplate, 'name' | 'category' | 'bodyText'> | null) => start('new', starter
    ? { name: starter.name, category: starter.category, bodyText: starter.bodyText }
    : { name: '', category: 'chair', bodyText: '' });

  async function handleSave() {
    setSaving(true);
    setSaveError('');
    const data = { ...draft, name: draft.name.trim() };
    try {
      await whenQueued(current ? onUpdate(current.id, data) : onAdd(data).then(() => undefined));
      setEditing(null);
    } catch (e) {
      setSaveError(plainError(e, 'Could not save. Try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!current) return;
    setSaving(true);
    try {
      await onDelete(current.id);
      setEditing(null);
    } finally {
      setSaving(false);
    }
  }

  const inEditor = editing !== null && (editing === 'new' ? true : current !== null);
  /** Typed words are asked about before they go, as in New Event. */
  const typed = inEditor && formChanged(draft, opened);
  function leave(go: () => void) { askToClose(typed, go); }

  return (
    <div className="dir-drawer-overlay" data-typed={typed ? '1' : undefined} {...backdropClose(() => leave(onClose))}>
      <div className="dir-drawer" ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Contract templates">
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">
            {inEditor ? (current ? 'Edit template' : 'New template') : 'Contract templates'}
          </span>
          <button className="dir-drawer-close" aria-label="Close" onClick={() => leave(onClose)}>×</button>
        </div>

        {!inEditor ? (
          <div className="dir-drawer-body">
            <p className="dir-field-hint" style={{ marginTop: 0 }}>
              The reusable agreement text contracts are issued from. Issuing freezes a copy
              onto the contract, so editing a template never changes terms already sent or signed.
            </p>
            {templates.length === 0 && (
              <div className="dir-empty-inline">No templates yet. Start from a generic one below.</div>
            )}
            {templates.map(t => (
              <button key={t.id} className="dir-tmpl-row" onClick={() => openEditor(t)}>
                <FileText size={15} />
                <span className="dir-tmpl-name">{t.name}</span>
                <span className="dir-tmpl-meta">{CATEGORY_LABEL[t.category]} · v{t.version}</span>
              </button>
            ))}
            {/* Contracts the sheet, the importer or "+ Add player" made have no
                agreement yet; one press gives them this template's text. */}
            {templates.map(t => {
              const n = needing.filter(c => c.category === t.category).length;
              if (!n) return null;
              return (
                <button key={`attach-${t.id}`} className="dir-btn dir-btn-ghost" style={{ marginTop: 10 }}
                  onClick={() => { onAttach(t); setAttached(`Attached “${t.name}” to ${n} contract${n === 1 ? '' : 's'}.`); }}>
                  Attach “{t.name}” to {n} contract{n === 1 ? '' : 's'} with no agreement
                </button>
              );
            })}
            {attached && <p className="dir-field-hint" role="status">{attached}</p>}
            <div className="dir-field">
              <label className="dir-label" htmlFor="tmpl-start">New template</label>
              <Pick id="tmpl-start" className="dir-select" value="" onChange={e => { if (e.target.value) startFrom(STARTER_TEMPLATES.find(s => s.name === e.target.value) ?? null); }}>
                <option value="">Start from…</option>
                {STARTER_TEMPLATES.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}
                <option value="blank">Blank</option>
              </Pick>
            </div>
          </div>
        ) : (
          <>
            <div className="dir-drawer-body">
              <div className="dir-field-row">
                <div className="dir-field">
                  <label className="dir-label">Name *</label>
                  <LineBox className="dir-input" value={draft.name} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} placeholder="e.g. Player agreement" />
                </div>
                <div className="dir-field">
                  <label className="dir-label">Written for</label>
                  <Pick className="dir-select" value={draft.category} onChange={e => setDraft(d => ({ ...d, category: e.target.value as PositionCategory }))}>
                    {(Object.keys(CATEGORY_LABEL) as PositionCategory[]).map(c => (
                      <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
                    ))}
                  </Pick>
                </div>
              </div>

              {/* The wrapper hears where the cursor last sat in the text box,
                  so a placeholder tapped below goes in there. */}
              <div className="dir-field" onSelect={trackCaret} onKeyUp={trackCaret} onClick={trackCaret}>
                <label className="dir-label">Agreement text *</label>
                <RichTextArea
                  className="dir-input dir-tmpl-body"
                  rows={14}
                  value={draft.bodyText}
                  onChange={v => setDraft(d => ({ ...d, bodyText: v }))}
                  placeholder="The agreement prose. Use the placeholders below for anything that comes from the contract itself."
                />
              </div>

              <details className="dir-tmpl-tokens">
                <summary>Placeholders</summary>
                <p className="dir-field-hint">
                  Tap one to put it in the text where the cursor is. Each contract fills it in
                  from its own fields when the agreement is shown or printed, so rates and dates
                  live on the contract, never in this text.
                </p>
                <dl>
                  {CONTRACT_TOKENS.map(t => (
                    <div key={t.token}>
                      <dt><button type="button" className="dir-tool-btn" aria-label={`Insert ${t.token}`} onClick={() => insertToken(t.token)}><code>{t.token}</code></button></dt>
                      <dd>{t.meaning}</dd>
                    </div>
                  ))}
                </dl>
              </details>

              {draft.bodyText.trim() && (
                <div className="dir-detail-section">
                  <div className="dir-detail-section-title">How it reads on a contract <span className="dir-detail-private">a sample player</span></div>
                  <div className="dir-contract-terms">
                    <NotesText text={resolveContractTokens(draft.bodyText, SAMPLE, ORG.orgFullName)} />
                  </div>
                </div>
              )}

              {current && (
                <p className="dir-field-hint">
                  Version {current.version}. Saving a text change bumps the version; contracts
                  already issued keep the copy (and version number) they were issued from.
                </p>
              )}

              {current && (
                confirmDelete ? (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="dir-btn dir-btn-danger" style={{ flex: 1 }} onClick={handleDelete} disabled={saving}>
                      Confirm delete
                    </button>
                    <button className="dir-btn dir-btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
                  </div>
                ) : (
                  <button className="dir-btn dir-btn-danger" onClick={() => setConfirmDelete(true)}>
                    <Trash2 size={15} /> Delete template
                  </button>
                )
              )}
            </div>
            {saveError && (
              <div style={{ padding: '4px 16px 0', fontSize: 13, color: 'var(--dir-danger)' }}>{saveError}</div>
            )}
            <div className="dir-drawer-footer">
              <button className="dir-btn dir-btn-ghost" onClick={() => leave(() => setEditing(null))}>Back</button>
              <button
                className="dir-btn dir-btn-primary"
                onClick={handleSave}
                disabled={saving || !draft.name.trim() || !draft.bodyText.trim()}
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
