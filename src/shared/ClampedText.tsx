import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import './clampedText.css';

declare const __ORG_PERSONNEL__: boolean;

/**
 * Shows the first few lines of a long block and a "Read more" toggle, so a
 * long announcement at the top of a home page does not push the day's
 * schedule off the screen. The toggle appears only when the text actually
 * overflows the clamp.
 */
export function ClampedText({ children, lines = 3, className = '', moreLabel = 'Read more', lessLabel = 'Show less' }: {
  children: ReactNode; lines?: number; className?: string; moreLabel?: string; lessLabel?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (typeof __ORG_PERSONNEL__ !== 'undefined' && __ORG_PERSONNEL__) {
      if (!el || open) return;
      // Asked of the text as it looks when it is cut (.clamped in personnelLook.css: whole lines, no typed blank ones), so
      // the cut falls between two lines and there are always more words behind the button. Asked again when its width
      // changes: a phone turned upright.
      const measure = () => {
        const shut = el.classList.contains('clamped');
        el.classList.add('clamped');
        setOverflows(el.scrollHeight > lines * 1.55 * parseFloat(getComputedStyle(el).fontSize) + 1);
        el.classList.toggle('clamped', shut);
      };
      measure();
      const seen = new ResizeObserver(measure);
      seen.observe(el);
      return () => seen.disconnect();
    }
    if (el && !open) setOverflows(el.scrollHeight > el.clientHeight + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `lines` is a caller's own number and never changes
  }, [children, open]);
  // max-height rather than -webkit-line-clamp: the body is rich text with
  // block children (paragraphs, lists), which line-clamp does not cut.
  // A post's line is 1.55 (.rt in richText.css): at 1.5 a whole three-line
  // post was 2px too tall and offered a "Read more" with nothing behind it.
  const clamp = open || (typeof __ORG_PERSONNEL__ !== 'undefined' && __ORG_PERSONNEL__ && !overflows) ? undefined : { maxHeight: `${lines * (typeof __ORG_PERSONNEL__ !== 'undefined' && __ORG_PERSONNEL__ ? 1.55 : 1.5)}em`, overflow: 'hidden' };
  return (
    <>
      <div ref={ref} className={typeof __ORG_PERSONNEL__ !== 'undefined' && __ORG_PERSONNEL__ && clamp ? `${className} clamped` : className} style={clamp}>{children}</div>
      {(overflows || open) && (
        <button
          type="button"
          className="clamped-text-toggle"
          onClick={e => { e.stopPropagation(); setOpen(o => !o); }}
        >
          {open ? lessLabel : moreLabel}
        </button>
      )}
    </>
  );
}
