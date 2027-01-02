import { FileText, Trash2 } from 'lucide-react';
import { ask } from '../../shared/overlayBack';

export interface DraftItem {
  id: string;
  title: string;
  /** "Saved 5 minutes ago · changes to a posted announcement" */
  sub: string;
  preview?: string;
}

/** The Drafts area (#drafts): unsent writing kept on this device, newest
 *  first. Tap a row to carry on; the bin asks before it deletes. */
export function DraftsList({ items, onOpen, onDelete, label = 'Drafts' }: {
  items: DraftItem[];
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  label?: string;
}) {
  if (items.length === 0) return null;
  return (
    <section className="dir-drafts" aria-label={label}>
      <div className="dir-label">{label} ({items.length})&nbsp;· kept on this device</div>
      {items.map(d => (
        <div key={d.id} className="dir-ens-row" onClick={() => onOpen(d.id)}>
          <FileText size={18} aria-hidden="true" style={{ flex: '0 0 auto', color: 'var(--dir-text-muted)' }} />
          <div className="dir-ens-info">
            <div className="dir-ens-name"><button type="button" className="dir-open-title">{d.title}</button></div>
            <div className="dir-ens-sub">{d.sub}</div>
            {d.preview && <div className="dir-ens-sub" style={{ whiteSpace: 'pre-line' }}>{d.preview}</div>}
          </div>
          <button
            type="button"
            className="dir-icon-btn"
            aria-label={`Delete draft: ${d.title}`}
            onClick={async e => {
              e.stopPropagation();
              if (await ask('Delete this draft? It cannot be brought back.', 'Delete')) onDelete(d.id);
            }}
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
    </section>
  );
}
