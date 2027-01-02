import { useEffect, useState, type ReactNode } from 'react';
import ReaderTools, { type ReaderTool } from './ReaderTools';
import { useModalA11y } from '../../shared/useModalA11y';
import { useAwake } from './useAwake';
import { keepSetup, openSetup } from './readerSetup';
import { CAME_EVENT, KEPT_EVENT, SETTINGS_KEY, SETUP_KEYS } from './readerSettings';
import { putSetup, setupAccount, watchSetup } from './markStore';
import './readerMotion.css';

declare const __ORG_READER__: 'on' | 'read-only' | 'off';
const NONE = () => {};
const NO_TURNS = { pace: 0, on: false, setPace: NONE, start: NONE, stop: NONE };

/** The metronome or the tuner from the home page (#reader-home-tools), with no part open: the reader's own card over the
 *  page, and its settings the account's as in the reader. Shut, it is gone, and the click with it. */
export default function HomeTools({ tool, onClose }: { tool: Extract<ReaderTool, 'metro' | 'tuner'>; onClose: () => void }): ReactNode {
  const [from] = useState(() => document.activeElement); // what opened it, before the card takes the keys
  useEffect(() => () => { (from as HTMLElement | null)?.focus?.({ preventScroll: true }); }, [from]);
  // The dissolve hides the card while it forms, and a hidden card takes no focus. With nothing focused, it gives it once formed.
  useEffect(() => { if (document.activeElement === from) (from as HTMLElement).blur(); }, [from]);
  // Escape and Back shut the card and nothing under it.
  const box = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  useAwake(); // a phone that locked would stop the click
  useEffect(() => {
    const who = setupAccount();
    let ls: Storage;
    try { ls = localStorage; } catch { return; }
    if (!who) return;
    openSetup(ls, who);
    const on = keepSetup({ ls, who, watch: f => watchSetup(who.uid, f), put: (v, was) => (__ORG_READER__ === 'on' ? putSetup(who.uid, v, was) : Promise.resolve()), busy: () => false,
      apply: () => { window.dispatchEvent(new Event(SETTINGS_KEY)); window.dispatchEvent(new Event(CAME_EVENT)); } });
    const wrote = () => on.changed(), hide = () => { if (document.hidden) on.settle(); };
    const tab = (e: StorageEvent) => { if (e.key?.startsWith('hub.partReader.') && ([...SETUP_KEYS.whole, ...SETUP_KEYS.split] as string[]).includes(e.key.slice(15))) on.elsewhere(); };
    window.addEventListener('storage', tab);
    window.addEventListener(KEPT_EVENT, wrote);
    document.addEventListener('visibilitychange', hide);
    return () => { window.removeEventListener('storage', tab); window.removeEventListener(KEPT_EVENT, wrote); document.removeEventListener('visibilitychange', hide); on.stop(); };
  }, []);
  return (
    <div ref={box} className="dir-part-reader dir-home-tools">
      <ReaderTools tool={tool} onClose={onClose} onRunning={NONE} onBpm={NONE} onTone={NONE} recording={false} cue={null} erased={[]} onBring={NONE} concert={false} auto={NO_TURNS} />
    </div>
  );
}
