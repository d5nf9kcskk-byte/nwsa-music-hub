import { Link } from 'react-router';
import { Link2 as LinkIcon } from 'lucide-react';
import { opensInNewTab, safeHref } from '../../shared/richTextParse';

/**
 * Related links (#linking) under an announcement or an event card. A stored
 * address goes through safeHref() again on the way out, not only through the
 * link picker on the way in, so a link that is not http(s), mailto or an
 * in-app path renders as nothing. In-app targets stay in the shell;
 * anything external opens in its own tab.
 */
export function LinkChips({ links }: { links?: { label: string; url: string }[] }) {
  const safe = (links ?? []).flatMap(l => {
    const href = safeHref(l.url);
    return href ? [{ label: l.label, href }] : [];
  });
  if (!safe.length) return null;
  return (
    <div className="pub-announce-links">
      {safe.map((l, i) => (
        l.href.startsWith('/')
          ? <Link key={`${l.href}-${i}`} to={l.href} className="pub-announce-link"><LinkIcon size={12} />{l.label}</Link>
          : opensInNewTab(l.href)
            ? <a key={`${l.href}-${i}`} href={l.href} target="_blank" rel="noopener noreferrer" className="pub-announce-link"><LinkIcon size={12} />{l.label}</a>
            : <a key={`${l.href}-${i}`} href={l.href} className="pub-announce-link"><LinkIcon size={12} />{l.label}</a>
      ))}
    </div>
  );
}
