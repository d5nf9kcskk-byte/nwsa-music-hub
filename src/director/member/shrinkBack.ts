/**
 * A panel of the marking tools, or a card under the bars (its holder), goes back into its button when it shuts (#reader-bar-points), as Newzik's do: a ref for a
 * panel React takes away at once. What is put back for a fifth of a second is the panel it has let go of: nothing in it can
 * be pressed or reached, and it holds nothing up. How it moves is in readerMotion.css; with reduced motion it does not come
 * back at all (no transition runs). No timer, no imports.
 */
export function shrinkBack(el: HTMLElement | null): (() => void) | undefined {
  if (!el) return undefined;
  return () => {
    const kit = el.parentElement, before = el.previousSibling;
    // Taken off the page, it forgets how far it was scrolled.
    const rolled = [el, ...el.querySelectorAll('*')].flatMap(e => (e.scrollTop || e.scrollLeft ? [[e, e.scrollLeft, e.scrollTop] as const] : []));
    queueMicrotask(() => {
      if (el.isConnected || !kit?.isConnected) return; // still there (React tries a ref twice as it is built), or the tools have gone too
      el.dataset.open = 'off';
      el.dataset.closing = '';
      el.inert = true;
      // Back where it was: a card's holder is placed by what stands before it.
      if (before?.parentNode === kit) before.after(el); else kit.append(el);
      for (const [e, x, y] of rolled) { e.scrollLeft = x; e.scrollTop = y; }
      const going = el.getAnimations({ subtree: true }).filter(a => a instanceof CSSTransition);
      if (!going.length) el.remove();
      else void Promise.allSettled(going.map(a => a.finished)).then(() => el.remove());
    });
  };
}
