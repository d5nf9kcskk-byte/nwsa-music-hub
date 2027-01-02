import { useEffect } from 'react';

/** The screen stays awake while this is on screen. The browser drops the lock whenever the app is hidden, so it is taken
 *  again on return. Absent or refused (older iPhones in a Home Screen app before iOS 18.4): the screen dims as usual. */
export function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const take = () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      navigator.wakeLock.request('screen').then(l => { if (gone) void l.release(); else lock = l; }).catch(() => {});
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => { gone = true; document.removeEventListener('visibilitychange', take); void lock?.release().catch(() => {}); };
  }, []);
}
