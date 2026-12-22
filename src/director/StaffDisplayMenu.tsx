import { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Check, Moon, Palette, SlidersHorizontal, Sun, SunMoon } from 'lucide-react';
import { ORG } from '../org';
import { setLookSeasonOn, useLook } from '../public/look';
import { LookSheet } from '../public/components/LookSheet';
import { useModalA11y } from '../shared/useModalA11y';
import type { PubThemeChoice } from '../public/theme';
import { ShowTips } from './quiet/Tip';
import '../public/components/textSize.css';

declare const __ORG_PERSONNEL__: boolean;

const OPTIONS: { value: PubThemeChoice; label: string; Icon: typeof Sun }[] = [
  { value: 'auto', label: 'Automatic', Icon: SunMoon },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
];

/**
 * The staff header's ONE Display button, every staff shell, both builds
 * (Grant, 2026-12-19: "all the visual effects should be in their own
 * dropdown"): Appearance (only where the shell has a theme choice to pass),
 * the season's switch when one is on, Colors & background, and on a school
 * build "Show tips" once they have been hidden (#quiet-pages).
 * The public header's DisplayMenu is the pattern (same icon, same classes);
 * the staff side keeps its own stored choices (`dir.theme`, `dir.look`).
 * One Escape closes one overlay (useModalA11y's stack).
 */
export function StaffDisplayMenu({ choice, onChoice }: { choice?: PubThemeChoice; onChoice?: (c: PubThemeChoice) => void }) {
  const [open, setOpen] = useState(false);
  const [flip, setFlip] = useState(false); // right-align when a left-aligned menu would run off the screen
  const [host, setHost] = useState<Element | null>(null); // where the open look sheet is portalled
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const { season, seasonOn } = useLook('dir');
  const close = () => { setOpen(false); btnRef.current?.focus(); };
  const menuRef = useModalA11y<HTMLDivElement>(close, open);

  // Tap anywhere else to dismiss.
  useEffect(() => {
    if (!open) return;
    const onDown = (ev: PointerEvent) => { if (!wrapRef.current?.contains(ev.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  return (
    <div className="pub-textsize-wrap dir-display-wrap" ref={wrapRef}>
      <button
        ref={btnRef}
        className="dir-hamburger dir-display-btn"
        onClick={e => { setFlip(e.currentTarget.getBoundingClientRect().left + 242 > window.innerWidth); setOpen(o => !o); }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Display"
        title="Display: light or dark, season, colors and background"
      >
        <SlidersHorizontal size={20} aria-hidden />
      </button>
      {open && (
        <div ref={menuRef} className={`pub-textsize-menu pub-display-menu dir-display-menu${flip ? ' flip' : ''}`} role="menu" aria-label="Display" tabIndex={-1}>
          {choice && onChoice && <div className="pub-textsize-menu-title">Appearance</div>}
          {choice && onChoice && OPTIONS.map(({ value, label, Icon }) => (
            <button
              key={value}
              role="menuitemradio"
              aria-checked={choice === value}
              className={`pub-textsize-opt ${choice === value ? 'active' : ''}`}
              onClick={() => { onChoice(value); setOpen(false); }}
            >
              <span className="pub-textsize-sample"><Icon size={16} /></span>
              <span className="pub-textsize-optlabel">{label}</span>
              {choice === value && <Check size={15} className="pub-textsize-check" />}
            </button>
          ))}
          {choice && onChoice && (season || ORG.personalize) && <div className="pub-textsize-sep" role="separator" />}
          {season && (
            <button
              role="menuitemcheckbox"
              aria-checked={seasonOn}
              className={`pub-textsize-opt ${seasonOn ? 'active' : ''}`}
              onClick={() => { setLookSeasonOn('dir', !seasonOn); setOpen(false); }}
            >
              <span className="pub-textsize-sample" aria-hidden="true">{season.season.icon}</span>
              <span className="pub-textsize-optlabel">{season.season.label.en} look</span>
              {seasonOn && <Check size={15} className="pub-textsize-check" />}
            </button>
          )}
          {ORG.personalize && (
            <button
              role="menuitem"
              className="pub-textsize-opt"
              onClick={e => { setOpen(false); setHost(e.currentTarget.closest('.dir-app') ?? document.body); }}
            >
              <span className="pub-textsize-sample"><Palette size={16} /></span>
              <span className="pub-textsize-optlabel">Colors &amp; background</span>
            </button>
          )}
          {!__ORG_PERSONNEL__ && <ShowTips onDone={() => setOpen(false)} />}
        </div>
      )}
      {/* Portalled into .dir-app: a sticky glass header traps a fixed overlay (see LookButton). */}
      {host && createPortal(<LookSheet side="dir" onClose={() => setHost(null)} />, host)}
    </div>
  );
}
