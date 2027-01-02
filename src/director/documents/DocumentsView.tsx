import { Pick } from '../../shared/Pick';
import { LineBox } from '../../shared/LineBox';
import { useMemo, useState, type FormEvent } from 'react';
import { FileText, Plus, ExternalLink, Paperclip, Clock } from 'lucide-react';
import './documents.css';
import { useDocuments } from '../hooks/useDocuments';
import { useEnsembles } from '../hooks/useEnsembles';
import { useMinuteTick } from '../hooks/useAnnouncements';
import { EnsembleFilter } from '../components/EnsembleFilter';
import { FileUpload } from '../components/FileUpload';
import { RichTextArea } from '../components/RichTextArea';
import { EditedByLine } from '../components/EditedByLine';
import { SchedulePublishField } from '../components/SchedulePublishField';
import { useModalA11y } from '../../shared/useModalA11y';
import { askToClose } from '../../shared/overlayBack';
import { musicEnsembles } from '../utils';
import { DOC_CATEGORIES, DOC_AUDIENCES, DOC_CATEGORY_COLOR } from '../../shared/docMeta';
import type {
  LibraryDocument, DocumentCategory, DocumentAudience, Ensemble, Attachment,
} from '../types';
import { backdropClose } from '../../shared/backdropClose';
import { GroupPicker } from '../components/GroupPicker';
import { linkAttrs } from '../../shared/richTextParse';
import { plainError } from '../../shared/plainError';

declare const __ORG_PERSONNEL__: boolean;

const CATEGORY_COLOR = DOC_CATEGORY_COLOR;

// Sentinel for the "General (school-wide)" pick in the ensemble filter.
const GENERAL = '__general__';

// ── Document form drawer ──────────────────────────────────────────────

interface FormProps {
  document: LibraryDocument | null;
  ensembles: Ensemble[];
  onSave: (data: Omit<LibraryDocument, 'id'>) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}

function DocumentForm({ document, ensembles, onSave, onDelete, onClose }: FormProps) {
  const [title, setTitle] = useState(document?.title ?? '');
  const [category, setCategory] = useState<DocumentCategory>(document?.category ?? 'Handbook');
  const [audience, setAudience] = useState<DocumentAudience>(document?.audience ?? 'All');
  const [ensembleIds, setEnsembleIds] = useState<string[]>(document?.ensembleIds ?? []);
  const [url, setUrl] = useState(document?.url ?? '');
  const [description, setDescription] = useState(document?.description ?? '');
  const [attachments, setAttachments] = useState<Attachment[]>(document?.file ? [document.file] : []);
  const [publishAt, setPublishAt] = useState<number | undefined>(document?.publishAt);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** Typed words are asked about before they go, as in New Event. A save still closes at once. */
  const leave = () => askToClose(!!panelRef.current?.dataset.typed, onClose);
  const panelRef = useModalA11y<HTMLDivElement>(__ORG_PERSONNEL__ ? leave : onClose, true, { closeOnBack: true });

  // Stable folder for uploads so a file can be attached while still creating the
  // doc — the folder id is independent of the Firestore document id.
  const [uploadId] = useState(() => document?.id ?? `new-${Date.now()}`);

  async function handleSave() {
    if (!title.trim()) { setSaveError('Give the document a title.'); return; }
    if (attachments.length === 0 && !url.trim()) {
      setSaveError('Add a file or a link.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      await Promise.race([
        onSave({
          title: title.trim(),
          category,
          audience: audience === 'All' ? undefined : audience,
          ensembleIds,
          file: attachments[0] ?? undefined,
          url: url.trim() || undefined,
          description: description.trim() || undefined,
          publishAt,
          createdAt: document?.createdAt ?? Date.now(),
          order: document?.order ?? 0,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Save timed out — check your connection')), 20_000)
        ),
      ]);
      onClose();
    } catch (err) {
      setSaving(false);
      setSaveError(plainError(err, 'Not saved. Check your connection, then try again.'));
    }
  }

  return (
    <div className="dir-drawer-overlay" {...backdropClose(__ORG_PERSONNEL__ ? leave : onClose)}>
      <div className="dir-drawer" role="dialog" aria-modal="true" aria-label={document ? 'Edit Document' : 'New Document'} tabIndex={-1} ref={panelRef} {...(__ORG_PERSONNEL__ ? { onInput: (e: FormEvent<HTMLDivElement>) => { e.currentTarget.dataset.typed = '1'; } } : {})}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">{document ? 'Edit Document' : 'New Document'}</span>
          <button className="dir-drawer-close" onClick={__ORG_PERSONNEL__ ? leave : onClose} {...(__ORG_PERSONNEL__ ? { 'aria-label': 'Close' } : {})}>×</button>
        </div>
        <div className="dir-drawer-body">
          {document && <EditedByLine updatedAt={document.updatedAt} updatedBy={document.updatedBy} />}
          <div className="dir-field">
            <label className="dir-label">Title *</label>
            <LineBox
              className="dir-input"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder={__ORG_PERSONNEL__ ? "e.g. Member Handbook 2026–27" : "e.g. Student Handbook 2025–26"}
              autoFocus
            />
          </div>

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Type</label>
              <Pick className="dir-select" value={category} onChange={e => setCategory(e.target.value as DocumentCategory)}>
                {DOC_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </Pick>
            </div>
            {/* High school / college is the school's split; an orchestra has neither. */}
            {__ORG_PERSONNEL__ ? null : (
            <div className="dir-field">
              <label className="dir-label">Audience</label>
              <Pick className="dir-select" value={audience} onChange={e => setAudience(e.target.value as DocumentAudience)}>
                {DOC_AUDIENCES.map(a => <option key={a} value={a}>{a}</option>)}
              </Pick>
            </div>
            )}
          </div>

          <div className="dir-field">
            <label className="dir-label">
              {__ORG_PERSONNEL__ ? 'Ensembles' : 'Ensembles & classes'} <span className="dir-label-hint">{__ORG_PERSONNEL__ ? 'leave empty for a document for everyone' : 'leave empty for a General (school-wide) document'}</span>
            </label>
            <GroupPicker
              ensembles={ensembles}
              value={ensembleIds}
              onChange={setEnsembleIds}
              label="Groups this document is for"
              emptyLabel={__ORG_PERSONNEL__ ? 'Everyone' : 'Everyone — a General document'}
            />
            {!__ORG_PERSONNEL__ && ensembleIds.length === 0 && (
              <div className="dir-field-hint">Tagged <strong>General</strong> — shown to everyone under General documents.</div>
            )}
          </div>

          <div className="dir-field">
            <label className="dir-label">
              Link <span className="dir-label-hint">{__ORG_PERSONNEL__ ? 'Google Drive or any web address' : 'Google Drive, district site, etc. — recommended'}</span>
            </label>
            <LineBox
              className="dir-input"
              inputMode="url"
              value={url}
              onChange={e => setUrl(e.target.value)}
              placeholder="https://…"
            />
            <div className="dir-field-hint">
              {__ORG_PERSONNEL__
                ? 'Upload the file to Google Drive (or similar) and paste its share link here. Every player can open a document, so never post parts here: parts go on the piece, where each player gets only their own.'
                : 'Upload the file to Google Drive (or similar) and paste its share link here.'}
            </div>
          </div>

          <div className="dir-field">
            <label className="dir-label">Or upload a file</label>
            <FileUpload
              attachments={attachments}
              onChange={setAttachments}
              folder={`documents/${uploadId}`}
              single
              label="Upload file (PDF, image, …)"
            />
          </div>

          <div className="dir-field">
            <label className="dir-label">Description</label>
            <RichTextArea
              value={description}
              onChange={setDescription}
              placeholder={__ORG_PERSONNEL__ ? 'Optional: what this is and who it is for' : "Optional — what this is, who it's for"}
            />
          </div>

          <SchedulePublishField publishAt={publishAt} onChange={setPublishAt} />

          {document && onDelete && (
            confirmDelete ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="dir-btn dir-btn-danger"
                  style={{ flex: 1 }}
                  onClick={async () => { await onDelete(); onClose(); }}
                  disabled={saving}
                >
                  Confirm Delete
                </button>
                <button className="dir-btn dir-btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
              </div>
            ) : (
              <button className="dir-btn dir-btn-danger" onClick={() => setConfirmDelete(true)}>
                Delete Document
              </button>
            )
          )}
        </div>
        {saveError && (
          <div style={{ padding: '4px 16px 0', fontSize: 13, color: 'var(--dir-danger)' }}>{saveError}</div>
        )}
        <div className="dir-drawer-footer">
          <button className="dir-btn dir-btn-ghost" onClick={__ORG_PERSONNEL__ ? leave : onClose}>Cancel</button>
          <button className="dir-btn dir-btn-primary" onClick={handleSave} disabled={saving || !title.trim()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main view ─────────────────────────────────────────────────────────

export function DocumentsView({
  initialEnsembleId = '',
  allowedEnsembleIds,
}: {
  initialEnsembleId?: string;
  /** Classroom-teacher scope: only these class sections. */
  allowedEnsembleIds?: string[];
}) {
  const { documents, loading, addDocument, updateDocument, deleteDocument } = useDocuments();
  const { ensembles: allEnsembles } = useEnsembles();
  const ensembles = allowedEnsembleIds
    ? allEnsembles.filter(e => allowedEnsembleIds.includes(e.id))
    : allEnsembles;
  const scopedDocuments = allowedEnsembleIds
    ? documents.filter(d => d.ensembleIds.some(id => allowedEnsembleIds.includes(id)))
    : documents;
  const musicEns = musicEnsembles(ensembles);
  const now = useMinuteTick(); // drives the "Scheduled · posts …" chip below

  const [filterEns, setFilterEns] = useState(initialEnsembleId);
  const [filterCat, setFilterCat] = useState<DocumentCategory | ''>('');
  const [addingNew, setAddingNew] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const ensName = (id: string) => ensembles.find(e => e.id === id)?.name ?? id;

  const shown = useMemo(() => scopedDocuments.filter(d => {
    if (filterCat && d.category !== filterCat) return false;
    if (!filterEns) return true;
    if (filterEns === GENERAL) return d.ensembleIds.length === 0;
    return d.ensembleIds.includes(filterEns);
  }), [scopedDocuments, filterEns, filterCat]);

  const editing = scopedDocuments.find(d => d.id === editingId) ?? null;

  return (
    <div>
      {__ORG_PERSONNEL__ ? (
        <div className="dir-section-header">
          <span className="dir-section-title">Documents</span>
          <div className="dir-section-header-actions">
            <button className="dir-btn dir-btn-primary dir-btn-sm" onClick={() => setAddingNew(true)}>
              <Plus size={15} style={{ verticalAlign: '-3px' }} /> New document
            </button>
          </div>
        </div>
      ) : (
        <div className="dir-section-header">
          <span className="dir-section-title">Document Repository</span>
        </div>
      )}

      {!loading && scopedDocuments.length === 0 && (
        <div className="dir-empty">
          <FileText size={40} />
          <h3>No documents yet</h3>
          <p>{__ORG_PERSONNEL__ ? 'Tap New document to add a handbook, a form or another file for the orchestra.' : 'Tap + to upload a syllabus, handbook, form, or other resource — tag it with an ensemble, or leave it General for the whole program.'}</p>
        </div>
      )}

      {scopedDocuments.length > 0 && (
        <div className="dir-doc-filters">
          <EnsembleFilter
            ensembles={ensembles}
            value={filterEns}
            onChange={setFilterEns}
            allLabel="All ensembles"
            // With one orchestra the filter hides itself once it has nothing else to offer.
            extraOptions={__ORG_PERSONNEL__ && musicEns.length < 2 ? undefined : [{ value: GENERAL, label: __ORG_PERSONNEL__ ? 'Everyone' : 'General (school-wide)' }]}
          />
          <div className="dir-ens-filter">
            <label className="dir-ens-filter-label">Type</label>
            <Pick className="dir-select dir-ens-filter-select" value={filterCat} onChange={e => setFilterCat(e.target.value as DocumentCategory | '')} aria-label="Filter by type">
              <option value="">All types</option>
              {DOC_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </Pick>
          </div>
        </div>
      )}

      <div className="dir-doc-list">
        {scopedDocuments.length > 0 && shown.length === 0 && (
          <div className="dir-empty-inline">No documents match this filter.</div>
        )}
        {shown.map(d => (
          <div key={d.id} className="dir-doc-card" onClick={() => setEditingId(d.id)}>
            <div className="dir-doc-card-top">
              <span
                className="dir-doc-badge"
                style={{ background: CATEGORY_COLOR[d.category] + '22', color: CATEGORY_COLOR[d.category] }}
              >
                {d.category}
              </span>
              {d.audience && d.audience !== 'All' && <span className="dir-doc-aud">{d.audience}</span>}
              {__ORG_PERSONNEL__ && linkAttrs(d.file?.url ?? d.url ?? '').href ? (
                <a className="dir-doc-source" {...linkAttrs(d.file?.url ?? d.url ?? '')} aria-label={`Open ${d.title}`} onClick={e => e.stopPropagation()}>
                  <ExternalLink size={14} /> Open
                </a>
              ) : (
              <span className="dir-doc-source">
                {d.file ? <><Paperclip size={12} /> File</> : <><ExternalLink size={12} /> Link</>}
              </span>
              )}
            </div>
            <div className="dir-doc-title">{__ORG_PERSONNEL__ ? <button type="button" className="dir-open-title">{d.title}</button> : d.title}</div>
            {d.publishAt && d.publishAt > now && (
              <div className="dir-ann-scheduled">
                <Clock size={11} style={{ verticalAlign: '-1.5px' }} /> Scheduled · posts{' '}
                {new Date(d.publishAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
              </div>
            )}
            {__ORG_PERSONNEL__ && ensembles.length < 2 ? null : <div className="dir-doc-ens">
              {d.ensembleIds.length === 0
                ? (__ORG_PERSONNEL__ ? 'Everyone' : 'General')
                : d.ensembleIds.map(ensName).join(', ')}
            </div>}
          </div>
        ))}
      </div>

      {__ORG_PERSONNEL__ ? null : <button className="dir-fab" onClick={() => setAddingNew(true)} aria-label="New document">
        <Plus size={22} />
      </button>}

      {addingNew && (
        <DocumentForm
          document={null}
          ensembles={musicEns}
          onSave={addDocument}
          onClose={() => setAddingNew(false)}
        />
      )}

      {editing && (
        <DocumentForm
          document={editing}
          ensembles={musicEns}
          onSave={data => updateDocument(editing.id, data)}
          onDelete={() => deleteDocument(editing.id)}
          onClose={() => setEditingId(null)}
        />
      )}
    </div>
  );
}
