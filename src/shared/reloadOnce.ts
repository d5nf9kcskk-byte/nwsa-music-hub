import { lazy as reactLazy, type ComponentType } from 'react';
import { mayLeave } from './overlayBack';

/** Loads the page again after a file was lost, each lost file asked for afresh first: Safari keeps a refusal. In index.html, whose own first files need it too (#first-files). */
export const loadAgain = () => (window as unknown as { hubAgain(): void }).hubAgain();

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
          mayLeave(() => { sessionStorage.setItem(key, '1'); loadAgain(); });
          return new Promise<never>(() => {}); // reloading, or kept on the form: never resolves
        }
      } catch { /* private mode: fall through to the error */ }
      throw err;
    });
}

/**
 * React's lazy() with a second try, for what the first screens are made of: lost once, the page is loaded again by itself. (An iPhone gets a
 * refused file on a new page only, never by asking again.) The mark is the import's own words: they name its file, so no two share one.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- what React's own lazy() takes
export const lazy = <C extends ComponentType<any>>(get: () => Promise<{ default: C }>) => reactLazy(() => reloadOnce(`lost ${String(get)}`, get()));
