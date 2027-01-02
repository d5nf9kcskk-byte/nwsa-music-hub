import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router';
import { t } from '../shared/i18n';
import { ask, HELD } from '../shared/overlayBack';

/** "Discard changes?" in the page's language. */
export const askDiscard = (back?: boolean) => ask(t('misc.discard'), t('misc.discardYes'), t('misc.discardNo'), back);

/**
 * A public form asks before Back, a link or the menu takes the page away with typed words on it. The form's root carries
 * `data-asks`; typing in it marks it `data-typed`, and a form that was sent is drawn no more, so it asks nothing. Give
 * that root a `key`, or the "sent" page keeps its element and the mark with it.
 */
export function useAskBeforeLeaving() {
  useEffect(() => {
    const mark = (e: Event) => (e.target as Element).closest?.('[data-asks]')?.setAttribute('data-typed', '1');
    document.addEventListener('input', mark);
    return () => document.removeEventListener('input', mark);
  }, []);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname
    && !!document.querySelector(HELD));
  // Back pressed again while it asks is stopped too: one question, and the last way out gets its answer.
  const now = useRef(blocker), asking = useRef(false);
  useEffect(() => {
    now.current = blocker;
    if (blocker.state !== 'blocked' || asking.current) return;
    asking.current = true;
    void askDiscard(false).then(yes => {
      asking.current = false;
      if (yes) document.querySelectorAll(HELD).forEach(form => form.removeAttribute('data-typed')); // given up: it holds nothing any more
      now.current[yes ? 'proceed' : 'reset']?.();
    });
  }, [blocker]);
}
