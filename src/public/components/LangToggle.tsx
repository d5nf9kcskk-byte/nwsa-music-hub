import { Check } from 'lucide-react';
import { setLang, useLang, getLang } from '../../shared/i18n';
import { eggOnce, spanishToggleTip } from '../../shared/whimsy';

/**
 * Language (#42): English / Español rows for the header's Display menu.
 * The choice persists in localStorage (nwsa.lang) via the i18n store.
 * `onCheer` shows the one-time Spanish tip.
 */
export function LangOptions({ onPicked, onCheer }: { onPicked: () => void; onCheer: (line: string) => void }) {
  const lang = useLang();
  function pick(next: 'en' | 'es') {
    setLang(next);
    onPicked();
    if (next === 'es' && eggOnce('es-tip')) onCheer(spanishToggleTip(getLang()));
  }
  return (
    <>
      <div className="pub-textsize-menu-title">Language / Idioma</div>
      {([['en', 'English'], ['es', 'Español']] as const).map(([value, label]) => (
        <button key={value} role="menuitemradio" aria-checked={lang === value} lang={value}
          className={`pub-textsize-opt ${lang === value ? 'active' : ''}`} onClick={() => pick(value)}>
          <span className="pub-textsize-sample">{value.toUpperCase()}</span>
          <span className="pub-textsize-optlabel">{label}</span>
          {lang === value && <Check size={15} className="pub-textsize-check" />}
        </button>
      ))}
    </>
  );
}
