import { useEffect, useRef } from 'react';
import './menuDot.css';

/**
 * The dot on the phone Menu button (personnel orgs only, loaded by
 * DirectorApp): on while the menu's Messages or Requests row would show a
 * count. Its children ARE those rows' badges (DirectorApp's `navBadge`), kept
 * out of sight, and the dot lights from them (menuDot.css), so the dot and the
 * rail can never disagree about whether something is waiting.
 *
 * A dot is colour only, so the button SAYS it too. The button's name is its
 * aria-label ("Menu"), which outranks any text inside it, so the label itself
 * gains "messages or requests waiting" while a badge is there, and gets its
 * own words back when this unmounts. Approvals never shows in a personnel
 * org's menu (ADULT_TABS), so these two rows are every badge it has.
 */
export default function MenuDot({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const dot = ref.current;
    const button = dot?.closest('button');
    if (!dot || !button) return;
    const base = button.getAttribute('aria-label') ?? 'Menu';
    const say = () => button.setAttribute('aria-label',
      dot.querySelector('.dir-nav-badge') ? `${base}, messages or requests waiting` : base);
    say();
    const watch = new MutationObserver(say);
    watch.observe(dot, { childList: true, subtree: true });
    return () => { watch.disconnect(); button.setAttribute('aria-label', base); };
  }, []);
  return <span ref={ref} className="dir-menu-waiting" aria-hidden="true">{children}</span>;
}
