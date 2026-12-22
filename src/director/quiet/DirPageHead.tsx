import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Fold } from './Fold';

interface PageAction { label: string; Icon: LucideIcon; onClick: () => void }

/**
 * The top of a staff page (#quiet-pages): its title, ONE main button at most,
 * and everything else in a More list. `main` is one object and not a list, so
 * a second main button cannot be passed.
 *
 * The bar above already shows the title, so here it is the page's heading for
 * a screen reader and is not drawn a second time.
 *
 * `lead` is the page's group picker or search box, on More's own line. Pass
 * `lead` or `main`, not both. It has to stay one line high: More's list opens
 * right under it.
 */
export function DirPageHead({ title, main, lead, more }: {
  title: string;
  main?: PageAction;
  lead?: ReactNode;
  /** Rows for the More list: <MoreRow> each, a few words on what it does. */
  more?: ReactNode;
}) {
  return (
    <div className="dir-page-head">
      <h1 className="dir-page-h1">{title}</h1>
      {main && (
        <button type="button" className="dir-btn dir-btn-primary dir-btn-compact" onClick={main.onClick}>
          <main.Icon size={16} /> {main.label}
        </button>
      )}
      {lead && <div className="dir-page-lead">{lead}</div>}
      {more && <Fold title="More"><div className="dir-more">{more}</div></Fold>}
    </div>
  );
}

/** One row of a More list: the action, and a few words on what it does. */
export function MoreRow({ label, note, Icon, onClick }: PageAction & { note?: string }) {
  return (
    <button type="button" className="dir-more-row" onClick={onClick}>
      <Icon size={18} />
      <span>{label}{note && <small>{note}</small>}</span>
    </button>
  );
}
