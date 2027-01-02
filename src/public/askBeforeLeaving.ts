import { useEffect } from 'react';
import { useBlocker } from 'react-router';
import { t } from '../shared/i18n';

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
    && !!document.querySelector('.pub-content [data-typed]') && !window.confirm(t('misc.discard')));
  useEffect(() => { if (blocker.state === 'blocked') blocker.reset(); }, [blocker]);
}
