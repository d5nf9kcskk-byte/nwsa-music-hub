import { useEffect, useState } from 'react';
import './textSize.css';

const KEY = 'nwsa.textsize';

export const TEXT_SIZES = [
  { value: 1, labelKey: 'textsize.normal' },
  { value: 1.15, labelKey: 'textsize.large' },
  { value: 1.3, labelKey: 'textsize.largest' },
] as const;

/**
 * Text size (#44): Normal / Large / Largest, remembered per device, applied as
 * zoom on the public shell. The choice is offered in the header's Display
 * menu (DisplayMenu in ThemeToggle.tsx).
 */
export function useTextSize(): [number, (n: number) => void] {
  const [size, setSize] = useState(() => {
    try { return Number(localStorage.getItem(KEY) ?? '1'); } catch { return 1; }
  });
  useEffect(() => {
    const el = document.querySelector('.pub-app') as HTMLElement | null;
    if (el) {
      el.style.setProperty('zoom', String(size));
      // Zoom enlarges dvh and --app-h too: a box as tall as the screen divides
      // by this, or it runs past the bottom (#page-fills).
      el.style.setProperty('--pub-zoom', String(size));
    }
    try { localStorage.setItem(KEY, String(size)); } catch { /* ignore */ }
  }, [size]);
  return [size, setSize];
}
