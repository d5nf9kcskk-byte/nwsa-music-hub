import { useState } from 'react';
import { X, Download, Printer, Share } from 'lucide-react';
import { useModalA11y } from '../../shared/useModalA11y';
import { asFile, canSave, printOrShare, savePart, sharesInstead } from './partHandOver';

/**
 * A part, handed over as a file (#reader-addon): what opens in place of the
 * reader in a build whose org has the reader add-on off. The Hub's base
 * delivery: the part's name, Save and Print, from the bytes already on the
 * device, never a link to the PDF (a Home Screen app can lose its way back).
 * Same props as PartReader, so the player page and the Library pick one or
 * the other and change nothing else; `marks` and the page are ignored.
 */
export default function PartFile({ bytes, title, fileName, note, onClose }: {
  bytes: Uint8Array;
  title: string;
  fileName: string;
  note?: string;
  opener?: HTMLElement;
  marks?: unknown;
  startPage?: number;
  startPlace?: number;
  onTurned?: (page: number, place: number) => void;
  onClose: () => void;
}) {
  const panel = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  const [printWord] = useState(() => (sharesInstead() ? 'Share' : 'Print'));
  const [saves] = useState(canSave);
  const [again, setAgain] = useState(false);
  const hand = async (go: (f: File) => Promise<boolean | 'again'>) => setAgain((await go(asFile(bytes, fileName))) === 'again');
  const action: React.CSSProperties = { minHeight: 44, minWidth: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '0 12px', fontSize: 'var(--m-15)', fontWeight: 700 };
  return (
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="dir-part-reader">
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px', minHeight: 48, borderBottom: '1px solid var(--dir-border)' }}>
        <button data-autofocus onClick={onClose} aria-label="Close the part" title="Close"
          style={{ minWidth: 44, minHeight: 44, display: 'grid', placeItems: 'center', background: 'transparent', border: 0, borderRadius: 8, color: 'inherit', cursor: 'pointer' }}>
          <X size={22} />
        </button>
        <div className="dir-part-reader-title">{title}</div>
      </header>
      {note && <p className="dir-part-reader-note">{note}</p>}
      <div className="dir-part-reader-failed">
        <p>{again ? 'Tap once more.' : saves ? 'Save it to open it in Files or your own reader, or print it.' : `${printWord} it from here.`}</p>
        <div>
          {saves && <button type="button" className="dir-tool-btn" style={action} onClick={() => { void hand(savePart); }}>
            <Download size={18} aria-hidden /> Save
          </button>}
          <button type="button" className="dir-tool-btn" style={action} onClick={() => { void hand(printOrShare); }}>
            {printWord === 'Share' ? <Share size={18} aria-hidden /> : <Printer size={18} aria-hidden />} {printWord}
          </button>
        </div>
      </div>
    </div>
  );
}
