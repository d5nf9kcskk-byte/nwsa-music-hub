import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { registerOverlayClose } from '../../shared/overlayBack';
import { useDissolvedState } from '../../shared/hub2Dissolve';

/** The staff shell's one page scroller (director.css). */
const scroller = () => document.querySelector('.dir-content');

/**
 * Which event is open as a page on the office calendar (#view-first), and the
 * way back: the calendar returns at the place it was left. `linked` is an
 * event another screen opened (Today, a search); Back returns to that screen,
 * so it takes no Back entry of its own.
 */
export function useEventPage(linked?: string) {
  const [open, setOpen] = useDissolvedState<{ id: string; linked?: boolean } | null>(linked ? { id: linked, linked: true } : null);
  // null: nothing to go back to yet. 0 is a place too, the top.
  const left = useRef<number | null>(linked ? 0 : null);
  const view = useCallback((id: string) => {
    left.current = scroller()?.scrollTop ?? 0;
    setOpen({ id });
  }, [setOpen]);
  const close = useCallback(() => setOpen(null), [setOpen]);
  useLayoutEffect(() => {
    if (open) scroller()?.scrollTo({ top: 0 });
    else if (left.current !== null) scroller()?.scrollTo({ top: left.current });
  }, [open]);
  useEffect(() => (open && !open.linked ? registerOverlayClose(close) : undefined), [open, close]);
  return { id: open?.id ?? '', view, close };
}
