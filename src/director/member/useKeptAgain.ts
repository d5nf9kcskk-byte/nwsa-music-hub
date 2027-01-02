import { useEffect, useEffectEvent } from 'react';
import { CAME_EVENT } from './readerSettings';

/** What another device chose has just been put on this one (PartReader's `setupCame`): read the kept values again. */
export function useKeptAgain(read: () => void) {
  const again = useEffectEvent(read);
  useEffect(() => {
    const on = () => again();
    window.addEventListener(CAME_EVENT, on);
    return () => window.removeEventListener(CAME_EVENT, on);
  }, []);
}
