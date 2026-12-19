import { useEffect, useRef, useState } from 'react';
import { Share2, Check } from 'lucide-react';
import { t } from './i18n';

/**
 * Share this page (#share). One control for every surface: the phone's share
 * sheet where there is one, otherwise the link goes to the clipboard and the
 * button says "Link copied". Works in a Home Screen app, which has no address
 * bar. Never a blob URL or a new window (WebKit 290847).
 *
 * `compact` drops the word below 1024px (the public header); the class is the
 * caller's to style.
 */
export function ShareButton({ url, title, compact, className }: { url?: string; title?: string; compact?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState('');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Synchronous up to navigator.share: an await before it loses the tap on iOS.
  function share() {
    const link = url ?? window.location.href;
    const name = title ?? document.title;
    if (typeof navigator.share === 'function') {
      navigator.share({ title: name, url: link }).catch((e: unknown) => {
        // AbortError = the person closed the sheet: that is fine, say nothing.
        if ((e as { name?: string } | null)?.name !== 'AbortError') void copy(link);
      });
      return;
    }
    void copy(link);
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      setManual(link); // refused: show it selected, so a long-press copies it
      return;
    }
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2000);
  }

  const word = copied ? t('share.copied') : t('share.label');
  if (manual) {
    return (
      <input className="share-btn-field" readOnly value={manual} aria-label={t('share.copyThis')}
        ref={el => { el?.focus(); el?.select(); }} onBlur={() => setManual('')} />
    );
  }
  return (
    <button type="button" className={`share-btn no-print${compact ? ' share-btn-compact' : ''}${className ? ` ${className}` : ''}`}
      onClick={share} aria-label={word} title={t('share.label')}>
      {copied ? <Check size={18} aria-hidden /> : <Share2 size={18} aria-hidden />}
      <span className="share-btn-word" aria-live="polite">{word}</span>
    </button>
  );
}
