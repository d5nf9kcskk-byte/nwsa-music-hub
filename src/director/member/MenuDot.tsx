import './menuDot.css';

/**
 * The dot on the phone Menu button (personnel orgs only, loaded by
 * DirectorApp): on while the menu's Messages or Requests row would show a
 * count. Its children ARE those rows' badges (DirectorApp's `navBadge`), kept
 * out of sight, and the dot lights from them (menuDot.css), so the dot and the
 * rail can never disagree about whether something is waiting.
 */
export default function MenuDot({ children }: { children: React.ReactNode }) {
  return <span className="dir-menu-waiting" aria-hidden="true">{children}</span>;
}
