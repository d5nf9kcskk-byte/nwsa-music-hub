import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';

declare const __ORG_PERSONNEL__: boolean;

/**
 * A fold-down row (#quiet-pages): the browser's own <details>, so it opens
 * from the keyboard and answers "find on this page" with nothing written
 * here. No animation, on purpose (hub2.selfcheck.ts, quiet-pages.selfcheck.mjs).
 *
 * - `says`: what is set inside, printed while it is closed ("Concerts,
 *   Required"), so a closed fold never hides that a filter is on.
 * - `open`: opens it when this turns true (an error inside, the current page,
 *   a choice that needs it), and again when it changes to another value that
 *   counts as true. It never closes one: only a person does that.
 * - `startOpen`: open when it first appears, and never again after that.
 * - `current`: the page you are on is inside. Its title is lit while closed.
 * - A field inside that fails the browser's own check opens it too, or the
 *   form would refuse to save and show nothing.
 *
 * The children are always mounted, so a field in a closed fold still saves.
 *
 * NEVER inside a fold: a cancellation or change strip, the concert check-in
 * window, forms owed, a consent box, "Not you?" and Forget, the control that
 * turns phone alerts off, the group picker, and any error message.
 */
export function Fold({ title, says, badge, open, startOpen, current, children }: {
  title: string;
  says?: string;
  badge?: ReactNode;
  open?: boolean | string;
  startOpen?: boolean;
  current?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [start] = useState(startOpen);
  useLayoutEffect(() => { if (start && ref.current) ref.current.open = true; }, [start]);
  useLayoutEffect(() => { if (open && ref.current) ref.current.open = true; }, [open]);
  return (
    <details ref={ref} className="dir-fold" onInvalidCapture={e => { e.currentTarget.open = true; }}>
      {/* The spaces are for a screen reader, which reads this as one line. */}
      <summary className="dir-fold-head" aria-current={current || undefined}>
        {title}
        {says && <>{' '}<span className="dir-fold-says">{says}</span></>}
        {badge && <>{' '}{badge}</>}
      </summary>
      <div className="dir-fold-body">{children}</div>
    </details>
  );
}

/** A fold on a screen both kinds of org use. A personnel org's fields stay out
 *  in the open, exactly as they were. */
export function SchoolFold(props: ComponentProps<typeof Fold>) {
  return __ORG_PERSONNEL__ ? <>{props.children}</> : <Fold {...props} />;
}
