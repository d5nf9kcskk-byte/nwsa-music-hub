import { useEffect, useRef } from 'react';
import { registerOverlayClose } from './overlayBack';

/**
 * The overlays open right now, oldest first. Every open overlay listens on
 * document, so without this one Escape reached them all: the announcement
 * preview closed and took the Announcements manager under it with it. Only
 * the overlay opened last answers Escape and traps Tab; when it closes, the
 * one under it answers again. `useModalA11y.selfcheck.ts` pins it.
 */
const openOverlays: object[] = [];
/** The keydown an overlay already answered. Closing one can unmount it (and
 *  take it off `openOverlays`) before the next listener on document runs, so
 *  the one under it must not take the same key press as its own. */
let answered: Event | null = null;

/** Put one overlay on top; returns its removal. */
export function openOverlay(me: object): () => void {
  openOverlays.push(me);
  return () => {
    const i = openOverlays.lastIndexOf(me);
    if (i >= 0) openOverlays.splice(i, 1);
  };
}

/** One open overlay's document keydown listener: Escape closes it and Tab
 *  stays inside `el`, but only while it is the top overlay. */
export function overlayKeys(me: object, el: HTMLElement, close: () => void) {
  const focusables = () => Array.from(el.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )).filter(n => n.offsetParent !== null);

  return function onKey(e: KeyboardEvent) {
    if (openOverlays[openOverlays.length - 1] !== me || answered === e) return;
    if (e.key === 'Escape') {
      answered = e;
      e.stopPropagation();
      // The key is used up: left to the browser, it would also close the question `close` may just have put up.
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    const f = focusables();
    if (f.length === 0) return;
    const first = f[0];
    const last = f[f.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === el)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };
}

/**
 * Overlay accessibility: Escape closes, Tab is trapped inside the panel, and
 * focus returns to the opener on close. Attach the returned ref to the panel
 * element and give it tabIndex={-1} (the panel itself takes initial focus so
 * mobile keyboards don't pop for the first input). With one overlay open over
 * another, only the top one answers Escape and Tab.
 *
 * Pass `{ closeOnBack: true }` for editing drawers/forms so the browser Back
 * button (or phone back gesture) closes the overlay instead of leaving the
 * page and dumping unsaved work (#back-nav). Leave it off for overlays whose
 * items themselves navigate on tap (nav menus, search) — for those, closing
 * happens as part of the navigation.
 */
export function useModalA11y<T extends HTMLElement>(
  onClose: () => void,
  active = true,
  opts?: { closeOnBack?: boolean },
) {
  const ref = useRef<T | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  const closeOnBack = opts?.closeOnBack ?? false;
  useEffect(() => {
    if (!active || !closeOnBack) return;
    return registerOverlayClose(() => closeRef.current());
  }, [active, closeOnBack]);

  useEffect(() => {
    if (!active) return;
    const el = ref.current;
    if (!el) return;
    const prev = document.activeElement as HTMLElement | null;
    el.focus({ preventScroll: true });

    // ponytail: open order decides the top. An overlay that mounts already
    // holding an open child would land under it; nothing opens that way today.
    const me = {};
    const leave = openOverlay(me);
    const onKey = overlayKeys(me, el, () => closeRef.current());
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      leave();
      prev?.focus?.({ preventScroll: true });
    };
  }, [active]);

  return ref;
}
