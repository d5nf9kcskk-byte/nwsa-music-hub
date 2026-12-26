import { useMemo } from 'react';
import { usePersonnel } from '../hooks/usePersonnel';
import { contractedSections } from '../office/officeCore';
import { forSections } from '../../shared/postAudience';

/**
 * Whose phones an announcement's alert goes to (#announce-push, personnel orgs
 * only, loaded lazily so the school's bundle never holds it): Everyone, or one
 * or more roster sections, the list Write to players offers. It limits the
 * alert and never who can read the post, and says so. The alert itself is sent
 * by functions/src/announcementPush.ts when the post is made or goes up.
 */
export default function AnnounceAlert({ sections, onChange, isUp, group }: {
  sections: string[];
  onChange: (sections: string[]) => void;
  /** The post is already showing: its alert has gone. */
  isUp: boolean;
  /** The orchestra picked in "Show to", if one is: the alert goes to its players only. */
  group?: string;
}) {
  const { personnel } = usePersonnel();
  // A section picked before its last player left the roster stays listed, so it can be unticked.
  const list = useMemo(() => [...new Set([...contractedSections(personnel), ...sections])].sort(), [personnel, sections]);
  return (
    <div className="dir-when-group dir-when-alert">
      <details>
        <summary>Phone alert: <strong>{forSections({ sections }) || 'For everyone'}{group ? ` in ${group}` : ''}</strong></summary>
        <div className="tick-list" role="group" aria-label="Who the phone alert is for">
          <label className="tick-row">
            <input type="checkbox" className="tick" checked={!sections.length} onChange={() => onChange([])} /> Everyone
          </label>
          {list.map(s => (
            <label key={s} className="tick-row">
              <input type="checkbox" className="tick" checked={sections.includes(s)}
                onChange={e => onChange(e.target.checked ? [...sections, s].sort() : sections.filter(x => x !== s))} /> {s}
            </label>
          ))}
        </div>
      </details>
      <p className="dir-field-hint">
        {isUp
          ? 'This post is already up, so saving it sends no new alert.'
          : `It goes to the phones of players who turned alerts on. ${group ? 'Choosing sections does not change who can read the post.' : 'Everyone can still read the post.'}`}
      </p>
    </div>
  );
}
