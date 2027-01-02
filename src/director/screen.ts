import { createElement, lazy, useEffect, useState, type ComponentProps, type ComponentType, type ReactNode } from 'react';
import { reloadOnce } from '../shared/reloadOnce';

/** Each screen's quiet fetch, run by DirectorApp once the first one is up. */
export const AHEAD: (() => Promise<unknown>)[] = [];
const MARK = 'nwsa.screenReload';
// A quiet fetch that failed. A style sheet is asked for once only and screens share some, so one mark for them all: the
// next screen opened loads the page again, where it would have come up with no styles and stayed so.
let lost = false;

/**
 * A screen in a file of its own (#screens-apart), so opening the Hub does not wait for it. All of them are fetched quietly
 * once the first one is up, and the service worker keeps them, so they open with no signal too. One whose file is here
 * opens at once: on its own, lazy() says "Loading…" for about a third of a second the first time, however quick the file,
 * because React holds a loading line that long once it has shown one.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- what React's own lazy() takes
export const screen = <C extends ComponentType<any>>(get: () => Promise<C>) => {
  let here: C | undefined;
  const fetched = () => get().then(c => (here = c));
  AHEAD.push(() => fetched().catch(() => { lost = true; }));
  const Later = lazy(() => reloadOnce(MARK, lost ? Promise.reject(new Error('A file of this screen did not come.')) : fetched()).then(c => ({ default: c })));
  return function Screen(props: ComponentProps<C>) {
    const [Now] = useState(() => ((!lost && here) || Later) as ComponentType<ComponentProps<C>>); // one or the other for as long as it is open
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
