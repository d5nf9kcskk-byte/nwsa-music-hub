import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useLocation, useNavigationType } from 'react-router';
import { keepTimes } from '../../director/utils';
import '../quietPublic.css';

/** How a person left each fold, by address, until the Hub is closed. Going into
 *  a concert from an open list and back again must not shut the list, nor open
 *  one they had closed. */
const left = new Map<string, boolean>();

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
  useLayoutEffect(() => { if (left.get(here) && ref.current) ref.current.open = true; }, [here]);
  // `key` is new on every tap, so the same link works twice. Going Back finds the
  // fold, and the place on the page, as the person left them.
  useEffect(() => {
    const fold = ref.current;
    if (hash !== `#${id}` || !fold || (goingBack && left.has(here))) return;
    fold.open = true;
    fold.scrollIntoView();
    // What is above it may still be loading and push it down (an iPhone does not
    // hold the place). Stay on it until the person moves, four seconds at most.
    const stay = new ResizeObserver(() => fold.scrollIntoView());
    stay.observe(fold.parentElement!);
    const moves = ['pointerdown', 'wheel', 'keydown'];
    const stop = () => { stay.disconnect(); clearTimeout(timer); moves.forEach(m => removeEventListener(m, stop, true)); };
    const timer = setTimeout(stop, 4000);
    moves.forEach(m => addEventListener(m, stop, true));
    return stop;
  }, [hash, id, key, goingBack, here]);
  return (
    // Keyed: going from one student's page to another's is a new fold.
    <details key={here} ref={ref} id={id} className="pub-fold" onToggle={e => { left.set(here, e.currentTarget.open); }}>
      {/* The spaces are for a screen reader, which reads this as one line. */}
      <summary className="pub-card pub-fold-head">
        <h2>{title}</h2>
        {says && <>{' '}<span className="pub-fold-says">{keepTimes(says)}</span></>}
        {badge && <>{' '}{badge}</>}
      </summary>
      <div className="pub-fold-body">{children}</div>
    </details>
  );
}
