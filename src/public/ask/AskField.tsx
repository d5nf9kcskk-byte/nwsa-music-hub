import { Search } from 'lucide-react';
import { useOutletContext } from 'react-router';
import { useLang } from '../../shared/i18n';
import { ASK_PLACEHOLDER } from './askEntry';

/** The Ask field on Home (#ask). It looks like a search box and opens the one
 *  search there is, so nothing is typed here. */
export function AskField() {
  const openSearch = useOutletContext<() => void>();
  const lang = useLang();
  return (
    <button
      type="button" className="pub-search pub-ask-field" onClick={openSearch}
      style={{ width: '100%', font: 'inherit', fontSize: 16, textAlign: 'start', cursor: 'pointer' }}
    >
      <Search size={18} aria-hidden="true" />
      <span>{ASK_PLACEHOLDER[lang]}</span>
    </button>
  );
}
