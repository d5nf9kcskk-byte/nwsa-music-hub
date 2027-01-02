import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

const roomAt = (b: HTMLElement, up?: boolean) => {
  const at = b.getBoundingClientRect();
  const top = b.closest('.dir-content')?.getBoundingClientRect().top ?? 0;
  return { tall: Math.max(120, up ? at.top - Math.max(0, top) - 14 : window.innerHeight - at.bottom - 20), left: at.right - 330 < (b.closest('.pm')?.getBoundingClientRect().left ?? 0) };
};

/**
 * Personnel's one menu shape (#personnel-view): a pill button and a small card
 * under it, for View and for More. Never a sheet from the side. A group is a
 * MenuGroup; its choices are MenuRound (one of these), MenuTick (any of these)
 * or MenuAction. A tick keeps the menu open, anything else closes it.
 * Escape, or a tap outside, closes it and gives the focus back to the button.
 * `up`: the card stands over its button (the bar at the foot of the screen).
 * `on`: what is open on the page is one of its choices, so the button looks chosen. `badge`: a count after its word.
 */
export function PersonnelMenu({ icon, label, up, on, badge, children }: { icon: ReactNode; label: string; up?: boolean; on?: boolean; badge?: ReactNode; children: ReactNode }) {
  /** Open: how tall the card may be (from under the button to the foot of the screen), and whether it hangs from the
   *  button's left edge, where the buttons have wrapped and there is no room for it to the left. */
  const [room, setRoom] = useState<{ tall: number; left: boolean } | null>(null);
  const open = room != null;
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = () => [...(root.current?.querySelectorAll<HTMLElement>('.pm-menu [role^="menuitem"]') ?? [])];
  const openIt = (b: HTMLElement) => {
    // Little room below it, as on a phone on its side: the button goes to the top first, so the card's last line can be reached.
    if (!up && window.innerHeight - b.getBoundingClientRect().bottom < 284) b.scrollIntoView({ block: 'start', behavior: 'instant' });
    setRoom(roomAt(b, up));
  };
  const close = () => { setRoom(null); button.current?.focus({ preventScroll: true }); };

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('.pm-menu [role^="menuitem"]')?.focus({ preventScroll: true });
    function onDown(e: Event) {
      if (root.current?.contains(e.target as Node)) return;
      setRoom(null);
      // What was tapped takes the focus; a tap on nothing gives it back to the button.
      setTimeout(() => { if (document.activeElement === document.body) button.current?.focus({ preventScroll: true }); });
    }
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key !== 'Escape') return;
      // Captured and stopped, as in FilterMenu: an Escape here closes the menu and nothing behind it.
      e.stopPropagation();
      e.preventDefault();
      setRoom(null);
      button.current?.focus({ preventScroll: true });
    }
    // The buttons can move while it is open (a list that loads late, a turned iPad): it picks its side again (#no-cut-words).
    const b = button.current, page = b?.closest('.pm') ?? b?.parentElement;
    const moved = new ResizeObserver(() => { if (b) setRoom(was => was && roomAt(b, up)); }); // never opens one that has just closed
    if (page) moved.observe(page);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      moved.disconnect();
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, up]);

  function onArrows(e: KeyboardEvent) {
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = e.key === 'ArrowDown' ? (at + 1) % all.length : e.key === 'ArrowUp' ? (at - 1 + all.length) % all.length
      : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    all[to]?.focus();
  }

  return (
    // tabIndex: Safari gives a tapped button no focus, but its nearest focusable parent. Without one here that is the page
    // behind, and the menu would close before the tap counts.
    <div className="dir-fm pm-menuwrap" tabIndex={-1} ref={root} onBlur={e => { if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setRoom(null); }}>
      <button
        ref={button} type="button" className={`dir-tool-btn${on ? ' active' : ''}`} aria-haspopup="menu" aria-expanded={open}
        onClick={e => (open ? close() : openIt(e.currentTarget))}
      >
        {icon} {label}{badge}
      </button>
      {open && (
        <div
          className={`dir-fm-panel pm-menu${room.left ? ' left' : ''}${up ? ' up' : ''}`} role="menu" aria-label={label} style={{ maxHeight: room.tall }} onKeyDown={onArrows}
          onClick={e => { if ((e.target as Element).closest('[data-closes]')) close(); }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function MenuGroup({ title, children }: { title: string; children: ReactNode }) {
  return <div className="pm-menu-group" role="group" aria-label={title}><h4 aria-hidden="true">{title}</h4>{children}</div>;
}

const Words = ({ label, small }: { label: string; small?: string }) => <span className="pm-menu-words">{label}{small && <small>{small}</small>}</span>;

/** Any of these. */
export function MenuTick({ label, small, n, on, onChange }: { label: string; small?: string; n?: number | string; on: boolean; onChange: () => void }) {
  return (
    <button type="button" className="dir-fm-opt tick-row" role="menuitemcheckbox" aria-checked={on} onClick={onChange}>
      <span className={`tick${on ? ' on' : ''}`} aria-hidden /><Words label={label} small={small} />{n != null && <span className="pm-menu-n">{n}</span>}
    </button>
  );
}

/** One of these. */
export function MenuRound({ label, n, on, onPick }: { label: string; n?: number | string; on: boolean; onPick: () => void }) {
  return (
    <button type="button" className="dir-fm-opt tick-row" role="menuitemradio" aria-checked={on} data-closes onClick={onPick}>
      <span className={`pm-round${on ? ' on' : ''}`} aria-hidden /><Words label={label} />{n != null && <span className="pm-menu-n">{n}</span>}
    </button>
  );
}

/** Opens something. */
export function MenuAction({ icon, label, small, onPick }: { icon: ReactNode; label: string; small?: string; onPick: () => void }) {
  return (
    <button type="button" className="dir-fm-opt tick-row" role="menuitem" data-closes onClick={onPick}>
      {icon}<Words label={label} small={small} />
    </button>
  );
}
