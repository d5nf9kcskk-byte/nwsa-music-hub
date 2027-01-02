import { createElement, lazy, useEffect, useState, type ComponentProps, type ComponentType, type ReactNode } from 'react';
import { reloadOnce } from '../shared/reloadOnce';

/** Each screen's quiet fetch, run by DirectorApp once the first one is up. */
export const AHEAD: (() => Promise<unknown>)[] = [];
const MARK = 'nwsa.screenReload';
// Style sheets that did not come (the signal went). Vite asks for each one once only, and screens share some, so a screen would
// come up with no styles and stay so: whenever one opens, they are asked for again, each in its own place in the page.
const missing = new Set<HTMLLinkElement>();
if (typeof window !== 'undefined') window.addEventListener('error', e => {
  if (e.target instanceof HTMLLinkElement && e.target.rel === 'stylesheet') missing.add(e.target);
}, true);
const styles = () => Promise.all([...missing].map(old => new Promise<void>(done => {
  const again = old.cloneNode() as HTMLLinkElement;
  again.onload = again.onerror = () => done();
  setTimeout(done, 3000); // a line that never answers: the screen comes without it
  missing.delete(old);
  old.replaceWith(again);
})));

/**
 * A screen in a file of its own (#screens-apart), so opening the Hub does not wait for it. All of them are fetched quietly
 * once the first one is up, and the service worker keeps them, so they open with no signal too. One whose file is here
 * opens at once: on its own, lazy() says "Loading…" for about a third of a second the first time, however quick the file,
 * because React holds a loading line that long once it has shown one.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- what React's own lazy() takes
export const screen = <C extends ComponentType<any>>(get: () => Promise<C>) => {
  let here: C | undefined;
  const fetched = () => styles().then(get).then(c => (here = c));
  AHEAD.push(() => fetched().catch(() => {})); // asked for again when it is opened
  const Later = lazy(() => reloadOnce(MARK, fetched()).then(c => ({ default: c })));
  return function Screen(props: ComponentProps<C>) {
    const [Now] = useState(() => (here ?? Later) as ComponentType<ComponentProps<C>>); // one or the other for as long as it is open
    useEffect(() => { void styles(); }, []);
    return createElement(Now, props);
  };
};

/** A level's whole page (a teacher's, an assistant's), not fetched ahead. Plain state, not lazy(): that third of a second would be at every opening. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
export const apart = <C extends ComponentType<any>>(get: () => Promise<C>, wait: ReactNode) => {
  let here: C | undefined;
  return function Apart(props: ComponentProps<C>) {
    const [Now, set] = useState(() => here), [gone, fail] = useState<unknown>();
    useEffect(() => { if (!Now) void reloadOnce(MARK, get()).then(c => { here = c; set(() => c); }, fail); }, [Now]);
    if (gone) throw gone;
    return Now ? createElement(Now as ComponentType<ComponentProps<C>>, props) : wait;
  };
};
