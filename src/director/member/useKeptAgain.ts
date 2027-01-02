import { useEffect, useEffectEvent } from 'react';
import { SETTINGS_KEY } from './readerSettings';

/** What another device chose has just been put on this one (PartReader's `setupCame`): read the kept values again. */
export function useKeptAgain(read: () => void) {
  const again = useEffectEvent(read);
  useEffect(() => {
    const on = () => again();
    window.addEventListener(SETTINGS_KEY, on);
    return () => window.removeEventListener(SETTINGS_KEY, on);
  }, []);
}
