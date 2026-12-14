import { useEffect, useState } from 'react';
import { X, Check, Circle } from 'lucide-react';
import { useModalA11y } from '../../shared/useModalA11y';

/**
 * Stage check (#stage-check): what a player checks by hand before a concert,
 * on one screen. Five lines. The Hub can test three of them itself (parts on
 * this device, the screen staying awake, the pedal); the other two are
 * reminders, because a web app cannot read or change Do Not Disturb or
 * Auto-Lock, and only some browsers tell it the battery level.
 *
 * It writes nothing and asks the Hub nothing: it works with no signal.
 */
// The keys the reader turns on, in and out of concert mode.
const FORWARD = ['ArrowRight', 'ArrowDown', 'PageDown', ' '];
const BACK = ['ArrowLeft', 'ArrowUp', 'PageUp'];

type Battery = { level: number; charging: boolean };
/** 'held': the screen will stay awake. 'no': this browser cannot hold it. */
type Awake = 'testing' | 'held' | 'no';

export default function StageCheck({ stored, total, onClose }: {
  /** How many of tonight's parts this device holds a current copy of, out of how many. */
  stored: number;
  total: number;
  onClose: () => void;
}) {
  const panel = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  const [awake, setAwake] = useState<Awake>(() => ('wakeLock' in navigator ? 'testing' : 'no'));
  const [battery, setBattery] = useState<Battery | null>(null);
  const [pedal, setPedal] = useState({ forward: false, back: false });

  // The reader's own test: ask for the screen lock, and let it go at once.
  useEffect(() => {
    let gone = false;
    if (!('wakeLock' in navigator)) return;
    navigator.wakeLock.request('screen')
      .then(l => { void l.release().catch(() => {}); if (!gone) setAwake('held'); })
      .catch(() => { if (!gone) setAwake('no'); });
    return () => { gone = true; };
  }, []);

  // Where the browser tells (not on an iPhone or iPad): the level, as a fact.
  useEffect(() => {
    let gone = false;
    const nav = navigator as Navigator & { getBattery?: () => Promise<Battery> };
    nav.getBattery?.().then(b => { if (!gone) setBattery({ level: b.level, charging: b.charging }); }).catch(() => {});
    return () => { gone = true; };
  }, []);

  // The pedal: any key it sends for forward, then for back. Nothing turns here.
  useEffect(() => {
    const listen = (e: KeyboardEvent) => {
      const forward = FORWARD.includes(e.key), back = BACK.includes(e.key);
      if (!forward && !back) return;
      // Space on the Close button is that button, not the pedal.
      if (e.key === ' ' && e.target instanceof Element && e.target.closest('button')) return;
      e.preventDefault();
      setPedal(p => ({ forward: p.forward || forward, back: p.back || back }));
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  const line = (ok: boolean, title: string, detail: string) => (
    <li data-ok={ok}>
      {ok ? <Check size={18} aria-hidden /> : <Circle size={18} aria-hidden />}
      <div><strong>{title}</strong><span>{detail}</span></div>
    </li>
  );
  const partsOk = total > 0 && stored === total;
  const low = !!battery && battery.level < 0.5 && !battery.charging;

  return (
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Stage check" className="dir-part-reader">
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px', minHeight: 48, borderBottom: '1px solid var(--dir-border)' }}>
        {/* No data-autofocus: focus stays on the panel, so a pedal that sends Space or Enter tests the pedal and does not press Close. */}
        <button onClick={onClose} aria-label="Close the stage check" title="Close"
          style={{ minWidth: 44, minHeight: 44, display: 'grid', placeItems: 'center', background: 'transparent', border: 0, borderRadius: 999, color: 'inherit', cursor: 'pointer' }}>
          <X size={22} />
        </button>
        <div className="dir-part-reader-title">Stage check</div>
      </header>
      <ul className="dir-stage-check">
        {line(partsOk,
          total === 0 ? 'No parts posted for tonight' : partsOk ? (total === 1 ? 'Your part is on this device' : `All ${total} parts are on this device`) : `${stored} of ${total} parts are on this device`,
          total === 0 ? 'Nothing to store.' : partsOk ? 'They open with no internet.' : 'Open the Hub once with internet before you leave for the hall, and they come down by themselves.')}
        {line(awake === 'held',
          awake === 'held' ? 'The screen stays awake while a part is open' : awake === 'no' ? 'This device may dim or lock during a piece' : 'Checking the screen…',
          awake === 'no' ? 'Set Auto-Lock to Never before you play: Settings, Display & Brightness, Auto-Lock.' : 'On an iPhone or iPad, Low Power Mode can still dim it: turn that off for the concert.')}
        {line(pedal.forward && pedal.back,
          pedal.forward && pedal.back ? 'Your pedal turns both ways' : 'Page-turn pedal',
          pedal.forward && pedal.back ? 'Forward and back both arrived.'
            : `Press forward, then back.${pedal.forward ? ' Forward arrived.' : ''}${pedal.back ? ' Back arrived.' : ''} No pedal? Skip this line.`)}
        {line(!!battery && !low,
          battery ? `Battery ${Math.round(battery.level * 100)}%${battery.charging ? ', charging' : ''}` : 'Check your battery',
          battery ? (low ? 'Under half. Charge it, or bring a cable.' : 'Enough for a concert.') : 'This device does not tell the Hub its battery level. A concert wants more than half.')}
        {line(false, 'Do Not Disturb',
          'The Hub cannot switch it on for you. Turn on Do Not Disturb (or a Focus) so no call or message covers the music.')}
      </ul>
    </div>
  );
}
