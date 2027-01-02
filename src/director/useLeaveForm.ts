import { useEffect, useRef, useState } from 'react';
import { askToClose, registerOverlayClose } from '../shared/overlayBack';
import { formChanged } from './schedule/formGuards';

/**
 * Every way out of a typed form asks first: ×, Cancel, Back, Escape, a click outside (`leave`), and the menu, a tab and
 * search, which look for `data-typed` on the form's root (`mayLeave`). `fields` is what the form holds now, `opened`
 * what it opened with when that is not its first render. A save closes the form itself and asks nothing.
 */
export function useLeaveForm(fields: object, opened?: object) {
  const [first] = useState(fields);
  const changed = formChanged(fields, opened ?? first);
  return { typed: changed ? '1' : undefined, leave: (go: () => void) => askToClose(changed, go) };
}

/** For a form that is no drawer: the browser's Back closes it, and not the page it is on, while `open`. */
export function useBackCloses(close: () => void, open = true) {
  const now = useRef(close);
  useEffect(() => { now.current = close; });
  useEffect(() => (open ? registerOverlayClose(() => now.current()) : undefined), [open]);
}
