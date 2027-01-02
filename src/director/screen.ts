import { createElement, lazy, useState, type ComponentProps, type ComponentType } from 'react';
import { reloadOnce } from '../shared/reloadOnce';

/**
 * A screen in a file of its own (#screens-apart), so opening the Hub does not wait for it. Every `screen()` is fetched
 * quietly once the first one is up (AHEAD, run by DirectorApp), and the service worker keeps them all, so they open with no
 * signal too. One whose file is here opens at once: on its own, lazy() says "Loading…" for about a third of a second the
 * first time, however quick the file, because React holds a loading line that long once it has shown one.
 */
export const AHEAD: (() => Promise<unknown>)[] = [];

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- what React's own lazy() takes
export const apart = <C extends ComponentType<any>>(get: () => Promise<C>, ahead = false) => {
  let here: C | undefined;
  const fetched = () => get().then(c => (here = c));
  if (ahead) AHEAD.push(fetched);
  const Later = lazy(() => reloadOnce('nwsa.screenReload', fetched()).then(c => ({ default: c })));
  return function Screen(props: ComponentProps<C>) {
    const [Now] = useState(() => (here ?? Later) as ComponentType<ComponentProps<C>>); // one or the other for as long as it is open
    return createElement(Now, props);
  };
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
export const screen = <C extends ComponentType<any>>(get: () => Promise<C>) => apart(get, true);
