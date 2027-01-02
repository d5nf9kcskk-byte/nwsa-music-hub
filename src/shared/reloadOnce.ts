import { mayLeave } from './overlayBack';

/**
 * A screen's own file, and what to do when it is gone: a deploy replaced it while this tab was open, so the page is
 * loaded again, once, to pick up the new version. A second failure in a row is thrown, as an error the person sees.
 * `key` is one sessionStorage mark per layer: an outer file that loads must not clear the mark of the one inside it.
 * A half-written form on the page is asked about first (the QR kit opens over one).
 */
export function reloadOnce<T>(key: string, file: Promise<T>): Promise<T> {
  return file
    .then(mod => {
      try { sessionStorage.removeItem(key); } catch { /* private mode */ }
      return mod;
    })
    .catch(async err => {
      // A moment later: a form just left, its words given up, is still on the page here, and was asked about a second time.
      await new Promise(go => setTimeout(go, 300));
      try {
        if (!sessionStorage.getItem(key)) {
          mayLeave(() => { sessionStorage.setItem(key, '1'); window.location.reload(); });
          return new Promise<never>(() => {}); // reloading, or kept on the form: never resolves
        }
      } catch { /* private mode: fall through to the error */ }
      throw err;
    });
}
