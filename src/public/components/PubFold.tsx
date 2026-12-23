import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useLocation, useNavigationType } from 'react-router';
import '../quietPublic.css';

/** Folds a person left open, by address, until the Hub is closed. Going into a
 *  concert from an open list and back again must not shut the list. */
const leftOpen = new Set<string>();

/**
 * A fold-down section on a public page (#quiet-pages): the browser's own
 * <details>, so it opens from the keyboard, with no animation, on purpose.
 *
 * - `says`: the first thing inside, printed while it is closed.
 * - `id`: a link to `#id` opens it and goes there (Next due, Ask, check-in).
 *
 * NEVER inside a fold: a cancelled or changed day, the check-in window, forms
 * owed, a consent box, "Not you?" and Forget, the control that turns alerts
 * off, and any error message.
 */
export function PubFold({ id, title, says, badge, children }: {
  id: string;
  title: string;
  says?: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const { pathname, hash, key } = useLocation();
  const goingBack = useNavigationType() === 'POP';
  const here = `${pathname}#${id}`;
  useLayoutEffect(() => { if (leftOpen.has(here) && ref.current) ref.current.open = true; }, [here]);
  // `key` is new on every tap, so the same link works twice. Going Back to a
  // fold that was left open keeps the place the person had scrolled to.
  useEffect(() => {
    if (hash !== `#${id}` || !ref.current) return;
    ref.current.open = true;
    if (!goingBack || !leftOpen.has(here)) ref.current.scrollIntoView();
  }, [hash, id, key, goingBack, here]);
  return (
    <details ref={ref} id={id} className="pub-fold" onToggle={e => { leftOpen[e.currentTarget.open ? 'add' : 'delete'](here); }}>
      {/* The spaces are for a screen reader, which reads this as one line. */}
      <summary className="pub-card pub-fold-head">
        <h2>{title}</h2>
        {says && <>{' '}<span className="pub-fold-says">{says}</span></>}
        {badge && <>{' '}{badge}</>}
      </summary>
      <div className="pub-fold-body">{children}</div>
    </details>
  );
}
