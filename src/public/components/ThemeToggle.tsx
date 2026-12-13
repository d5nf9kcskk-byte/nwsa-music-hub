import { useEffect, useRef, useState } from 'react';
import { Check, Moon, Palette, Sun, SunMoon } from 'lucide-react';
import { t, useLang, getLang } from '../../shared/i18n';
import { usePubTheme, setPubTheme, resolvedPubTheme } from '../theme';
import type { PubThemeChoice } from '../theme';
import { setPubSeasonOn, useLook } from '../look';
import { darkModeToastLine, eggOnce } from '../../shared/whimsy';
import { useEggCheer } from '../../shared/useEggCheer';
import { NoteBurst } from '../../shared/NoteBurst';

const OPTIONS: { value: PubThemeChoice; labelKey: string; Icon: typeof Sun }[] = [
  { value: 'auto', labelKey: 'theme.auto', Icon: SunMoon },
  { value: 'light', labelKey: 'theme.light', Icon: Sun },
  { value: 'dark', labelKey: 'theme.dark', Icon: Moon },
];

/**
 * Dark-view control (#dark-view), styled and structured like the "Aa"
 * text-size pill next to it: a labeled menu — Automatic / Light / Dark —
 * remembered per device. `onCustomize` adds "Colors & background…" (#look)
 * under the three choices; the layout passes it only when the org has a palette.
 */
export function ThemeToggle({ onCustomize }: { onCustomize?: () => void }) {
  const lang = useLang(); // re-render the menu labels on EN/ES switch
  const choice = usePubTheme();
  const { season, seasonOn } = useLook();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const { cheer, show } = useEggCheer();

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

  const EffectiveIcon = resolvedPubTheme(choice) === 'dark' ? Moon : Sun;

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
        className={`pub-textsize ${choice !== 'auto' ? 'adjusted' : ''}`}
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('theme.label')}
        title={t('theme.label')}
      >
        <EffectiveIcon size={16} />
      </button>
      {open && (
        <div className="pub-textsize-menu" role="menu" aria-label={t('theme.label')}>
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
