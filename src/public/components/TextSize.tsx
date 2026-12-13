import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { t, useLang } from '../../shared/i18n';
import './textSize.css';

const KEY = 'nwsa.textsize';

const OPTIONS = [
  { value: 1, labelKey: 'textsize.normal' },
  { value: 1.15, labelKey: 'textsize.large' },
  { value: 1.3, labelKey: 'textsize.largest' },
] as const;

/**
 * "Aa" text-size control (#44). Opens a small labeled menu — Normal / Large /
 * Largest — so it's clear what the button does before you commit to anything.
 * The choice is remembered per device.
 */
export function TextSizeControl() {
  useLang(); // re-render the menu labels on EN/ES switch
  const [size, setSize] = useState(() => {
    try { return Number(localStorage.getItem(KEY) ?? '1'); } catch { return 1; }
  });
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const el = document.querySelector('.pub-app') as HTMLElement | null;
    if (el) el.style.setProperty('zoom', String(size));
    try { localStorage.setItem(KEY, String(size)); } catch { /* ignore */ }
  }, [size]);

  // Tap anywhere else to dismiss the menu; Escape closes it and hands focus
  // back to the button that opened it.
  useEffect(() => {
    if (!open) return;
    function onDown(ev: PointerEvent) {
      if (!wrapRef.current?.contains(ev.target as Node)) setOpen(false);
    }
    function onKey(ev: KeyboardEvent) {
      if (ev.key !== 'Escape') return;
      setOpen(false);
      btnRef.current?.focus();
    }
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="pub-textsize-wrap" ref={wrapRef}>
      <button
        ref={btnRef}
        className={`pub-textsize ${size !== 1 ? 'adjusted' : ''}`}
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('textsize.label')}
        title={t('textsize.label')}
      >
        Aa
      </button>
      {open && (
        <div className="pub-textsize-menu" role="menu" aria-label={t('textsize.label')}>
          <div className="pub-textsize-menu-title">{t('textsize.label')}</div>
          {OPTIONS.map(o => (
            <button
              key={o.value}
              role="menuitemradio"
              aria-checked={size === o.value}
              className={`pub-textsize-opt ${size === o.value ? 'active' : ''}`}
              onClick={() => { setSize(o.value); setOpen(false); }}
            >
              <span className="pub-textsize-sample" style={{ fontSize: `${Math.round(13 * o.value)}px` }}>Aa</span>
              <span className="pub-textsize-optlabel">{t(o.labelKey)}</span>
              {size === o.value && <Check size={15} className="pub-textsize-check" />}
              {/* Hidden delight (#easter-eggs): the loudest setting gets a dynamic marking. */}
              {o.value === 1.3 && size === o.value && <span className="pub-textsize-ff">ff</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
