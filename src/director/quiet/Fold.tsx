import { useLayoutEffect, useRef, type ReactNode } from 'react';

/**
 * A fold-down row (#quiet-pages): the browser's own <details>, so it opens
 * from the keyboard and answers "find on this page" with nothing written
 * here. A closed one prints only its title. No animation, on purpose (hub2.selfcheck.ts and
 * quiet-pages.selfcheck.mjs).
 *
 * - `says`: what is set inside, printed while it is closed ("Concerts,
 *   Required"), so a closed fold never hides that a filter is on.
 * - `open`: opens it when this turns true (an error inside, the current page,
 *   a choice that needs it), and again when it changes to another value that
 *   counts as true. It never closes one: only a person does that.
 * - A field inside that fails the browser's own check opens it too, or the
 *   form would refuse to save and show nothing.
 *
 * The children are always mounted, so a field in a closed fold still saves.
 *
 * NEVER inside a fold: a cancellation or change strip, the concert check-in
 * window, forms owed, a consent box, "Not you?" and Forget, the control that
 * turns phone alerts off, the group picker, and any error message.
 */
export function Fold({ title, says, badge, open, children }: {
  title: string;
  says?: string;
  badge?: ReactNode;
  open?: boolean | string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => { if (open && ref.current) ref.current.open = true; }, [open]);
  return (
    <details ref={ref} className="dir-fold" onInvalidCapture={e => { e.currentTarget.open = true; }}>
      <summary className="dir-fold-head">
        {title}
        {says && <span className="dir-fold-says">{says}</span>}
        {badge}
      </summary>
      <div className="dir-fold-body">{children}</div>
    </details>
  );
}
