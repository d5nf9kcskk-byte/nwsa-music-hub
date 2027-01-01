import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ruler } from 'lucide-react';
import { useModalA11y } from '../../shared/useModalA11y';
import { backdropClose } from '../../shared/backdropClose';
import { BUILD_ID } from '../../pwa';
import { keepReturns, measure, readReturns } from './returnLog';

/**
 * The screen test's row in the admin menu (#screen-test, returnLog.ts). Touch
 * devices only. As with Alerts on this device, the RAIL row owns the panel and
 * the keeping: it stays mounted at every width.
 */
const OPEN_EVENT = 'hub:open-screen-test';
const TOUCH = navigator.maxTouchPoints > 0;

export function ScreenTestRow({ rail, onOpen }: { rail?: boolean; onOpen?: () => void }) {
  // Read as the panel opens, before its own focus changes anything.
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (!rail || !TOUCH) return undefined;
    const stop = keepReturns(BUILD_ID);
    const show = () => setText([`now: ${measure().join(', ')}`, ...readReturns()].join('\n\n'));
    window.addEventListener(OPEN_EVENT, show);
    return () => { stop(); window.removeEventListener(OPEN_EVENT, show); };
  }, [rail]);
  if (!TOUCH) return null;
  return (
    <>
      <button className={rail ? 'dir-rail-item' : 'dir-menu-item'} onClick={() => { window.dispatchEvent(new Event(OPEN_EVENT)); onOpen?.(); }}>
        <Ruler size={rail ? 18 : 19} /> Screen test
      </button>
      {text !== null && createPortal(<ScreenTestPanel text={text} onClose={() => setText(null)} />, document.querySelector('.dir-app') ?? document.body)}
    </>
  );
}

function ScreenTestPanel({ text, onClose }: { text: string; onClose: () => void }) {
  const panelRef = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  const [said, setSaid] = useState('');
  const copy = () => navigator.clipboard.writeText(text).then(() => setSaid('Copied.'), () => setSaid('It did not copy. Press and hold the numbers to copy them yourself.'));
  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer" role="dialog" aria-modal="true" aria-label="Screen test" tabIndex={-1} ref={panelRef}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title"><Ruler size={16} style={{ verticalAlign: '-2px' }} /> Screen test</span>
          <button className="dir-drawer-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="dir-drawer-body">
          <p style={{ marginTop: 0 }}>Open this right after the keyboard does not come back, or a gap shows at the foot of the screen. Then press Copy.</p>
          <p className="dir-field-hint">These are sizes from the last few times you came back to the Hub, newest first. They stay on this device. Nothing you type is kept.</p>
          <button className="dir-btn dir-btn-primary" style={{ flex: '0 0 auto' }} onClick={() => { void copy(); }}>Copy</button>
          <p className="dir-field-hint" role="status">{said}</p>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 13, userSelect: 'text', WebkitUserSelect: 'text' }}>{text}</pre>
        </div>
      </div>
    </div>
  );
}
