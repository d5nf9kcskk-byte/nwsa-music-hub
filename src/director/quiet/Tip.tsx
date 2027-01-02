import { useSyncExternalStore, type ReactNode } from 'react';
import { Lightbulb } from 'lucide-react';

declare const __ORG_PERSONNEL__: boolean;

const KEY = 'hub.tipsHidden';
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
let hidden: boolean | undefined;
function tipsHidden(): boolean {
  if (hidden === undefined) {
    try { hidden = localStorage.getItem(KEY) === '1'; } catch { hidden = false; /* no storage: tips show */ }
  }
  return hidden;
}

/** Tips on or off for this device (#quiet-pages). One choice, every page. */
function setTipsHidden(next: boolean) {
  hidden = next;
  try {
    if (next) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY);
  } catch { /* no storage: it holds until the app closes */ }
  for (const fn of listeners) fn();
}

const useTipsHidden = () => useSyncExternalStore(subscribe, tipsHidden);

/** One line on what a page is for. "Hide tips" takes every one of them away
 *  on this device; the Display menu brings them back. */
export function Tip({ children }: { children: ReactNode }) {
  if (useTipsHidden()) return null;
  return (
    <div className="dir-page-hint dir-tip no-print">
      {/* A real space, so the link stands off the sentence and still starts a line of its own at the edge. */}
      {__ORG_PERSONNEL__ ? <>{children} </> : children}
      <button type="button" className="dir-inline-link" onClick={() => { setTipsHidden(true); document.getElementById('main')?.focus(); }}>Hide tips</button>
    </div>
  );
}

/** The way back, in the Display menu every staff shell has. There only while
 *  tips are hidden. */
export function ShowTips({ onDone }: { onDone: () => void }) {
  if (!useTipsHidden()) return null;
  return (
    <button type="button" role="menuitem" className="pub-textsize-opt" onClick={() => { setTipsHidden(false); onDone(); }}>
      <span className="pub-textsize-sample"><Lightbulb size={16} /></span>
      <span className="pub-textsize-optlabel">Show tips</span>
    </button>
  );
}
