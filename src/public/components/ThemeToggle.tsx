import { useEffect, useRef, useState } from 'react';
import { Check, Moon, Palette, SlidersHorizontal, Sun, SunMoon } from 'lucide-react';
import { t, useLang, getLang } from '../../shared/i18n';
import { usePubTheme, setPubTheme, resolvedPubTheme } from '../theme';
import type { PubThemeChoice } from '../theme';
import { setPubSeasonOn, useLook } from '../look';
import { darkModeToastLine, eggOnce } from '../../shared/whimsy';
import { useEggCheer } from '../../shared/useEggCheer';
import { NoteBurst } from '../../shared/NoteBurst';
import { useTextSize, TEXT_SIZES } from './TextSize';
import { LangOptions } from './LangToggle';

declare const __ORG_PERSONNEL__: boolean;

const OPTIONS: { value: PubThemeChoice; labelKey: string; Icon: typeof Sun }[] = [
  { value: 'auto', labelKey: 'theme.auto', Icon: SunMoon },
  { value: 'light', labelKey: 'theme.light', Icon: Sun },
  { value: 'dark', labelKey: 'theme.dark', Icon: Moon },
];

/**
 * The header's one Display menu (#share, Grant 2026-12-19: one dropdown for
 * language, text and look). Language (school only: a personnel org is English
 * only), Text size (#44), Appearance (#dark-view), and "Colors & background…"
 * (#look) when the layout passes `onCustomize`. Each choice is remembered per
 * device, as before.
 */
export function DisplayMenu({ onCustomize }: { onCustomize?: () => void }) {
  const lang = useLang(); // re-render the menu labels on EN/ES switch
  const choice = usePubTheme();
  const { season, seasonOn } = useLook();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const { cheer, show } = useEggCheer();
  const [size, setSize] = useTextSize();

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

  function pick(value: PubThemeChoice) {
    setPubTheme(value);
    setOpen(false);
    if (resolvedPubTheme(value) === 'dark' && eggOnce('dark-notturno')) {
      show(darkModeToastLine(getLang()));
    }
  }

  return (
    <div className="pub-textsize-wrap" ref={wrapRef}>
      <button
        ref={btnRef}
        className="pub-hamburger pub-display-btn"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('display.label')}
        title={t('display.label')}
      >
        <SlidersHorizontal size={20} aria-hidden />
      </button>
      {open && (
        <div className="pub-textsize-menu pub-display-menu" role="menu" aria-label={t('display.label')}>
          {__ORG_PERSONNEL__ ? null : <LangOptions onPicked={() => setOpen(false)} onCheer={show} />}
          {__ORG_PERSONNEL__ ? null : <div className="pub-textsize-sep" role="separator" />}
          <div className="pub-textsize-menu-title">{t('textsize.label')}</div>
          {TEXT_SIZES.map(o => (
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
              {o.value === 1.3 && size === o.value && <span className="pub-textsize-ff">ff</span>}
            </button>
          ))}
          <div className="pub-textsize-sep" role="separator" />
          <div className="pub-textsize-menu-title">{t('theme.label')}</div>
          {OPTIONS.map(({ value, labelKey, Icon }) => (
            <button
              key={value}
              role="menuitemradio"
              aria-checked={choice === value}
              className={`pub-textsize-opt ${choice === value ? 'active' : ''}`}
              onClick={() => pick(value)}
            >
              <span className="pub-textsize-sample"><Icon size={16} /></span>
              <span className="pub-textsize-optlabel">{t(labelKey)}</span>
              {choice === value && <Check size={15} className="pub-textsize-check" />}
            </button>
          ))}
          {onCustomize && (
            <>
              <div className="pub-textsize-sep" role="separator" />
              {/* The season's one-tap off switch (#seasons): off puts the
                  student's own colors straight back. */}
              {season && (
                <button
                  role="menuitemcheckbox"
                  aria-checked={seasonOn}
                  className={`pub-textsize-opt ${seasonOn ? 'active' : ''}`}
                  onClick={() => { setPubSeasonOn(!seasonOn); setOpen(false); }}
                >
                  <span className="pub-textsize-sample" aria-hidden="true">{season.season.icon}</span>
                  <span className="pub-textsize-optlabel">{t('season.menuOn', { name: season.season.label[lang] })}</span>
                  {seasonOn && <Check size={15} className="pub-textsize-check" />}
                </button>
              )}
              <button role="menuitem" className="pub-textsize-opt" onClick={() => { setOpen(false); onCustomize(); }}>
                <span className="pub-textsize-sample"><Palette size={16} /></span>
                <span className="pub-textsize-optlabel">{t('look.open')}</span>
              </button>
            </>
          )}
        </div>
      )}
      <NoteBurst cheer={cheer} />
    </div>
  );
}
