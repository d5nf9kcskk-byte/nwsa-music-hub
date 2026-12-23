import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronLeft, type LucideIcon } from 'lucide-react';
import { Fold } from './Fold';

interface PageAction { label: string; Icon: LucideIcon; onClick: () => void; disabled?: boolean }

/** "Back" was pressed in a view that had taken the page's place (DirBack). The
 *  page may load before its head is there, so the head itself looks. */
let cameBack = false;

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
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!cameBack) return;
    cameBack = false;
    box.current?.querySelector('summary')?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="dir-page-head" ref={box}>
      <h1 className="dir-page-h1">{title}</h1>
      {main && (
        <button type="button" className="dir-btn dir-btn-primary dir-btn-compact" disabled={main.disabled} onClick={main.onClick}>
          <main.Icon size={16} /> {main.label}
        </button>
      )}
      {lead && <div className="dir-page-lead">{lead}</div>}
      {more && <Fold title="More"><div className="dir-more">{more}</div></Fold>}
    </div>
  );
}

/** One row of a More list: the action, and a few words on what it does. With
 *  `href` it is a link instead (an email to write). */
export function MoreRow({ label, note, Icon, onClick, disabled, href }: Omit<PageAction, 'onClick'> & { note?: string } & (
  { onClick: () => void; href?: undefined } | { href: string; onClick?: undefined }
)) {
  const inside = <><Icon size={18} /><span>{label}{note && <small>{note}</small>}</span></>;
  return href && !disabled
    ? <a className="dir-more-row" href={href}>{inside}</a>
    : <button type="button" className="dir-more-row" disabled={disabled} onClick={onClick}>{inside}</button>;
}

/**
 * The top of a view that a More row opened in place of the page: the way back,
 * and what this is. The row that was pressed is gone by then, and so is this
 * button once it is pressed, so focus is put on the title here and on More
 * afterwards. Without that a keyboard starts again from the top of the page.
 */
export function DirBack({ to, title, onBack }: { to: string; title: string; onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className="dir-quiet-top">
      <button type="button" className="dir-day-back dir-back" onClick={() => { cameBack = true; onBack(); }}><ChevronLeft size={18} /> {to}</button>
      <h1 className="dir-back-title" ref={heading} tabIndex={-1}>{title}</h1>
    </div>
  );
}
