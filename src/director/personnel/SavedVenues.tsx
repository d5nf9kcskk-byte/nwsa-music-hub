import { Pick } from '../../shared/Pick';
import { useLocations } from '../hooks/useLocations';
const key = (s?: string) => (s ?? '').trim().toLowerCase();

/**
 * Saved venues on the event form (#venues, personnel orgs): a venue is typed
 * once, then picked. A venue is an entry in the existing `locations` list
 * (`room` is the name the event's Location holds, `address` the street
 * address), so no new collection and no rules change: staff write it, as
 * before. The address itself comes from the Venue address search (#284).
 */
export function SavedVenues({ name, address, onPick }: { name: string; address: string; onPick: (name: string, address: string) => void }) {
  const { locations, addLocation, updateLocation, deleteLocation } = useLocations();
  const saved = locations.find(l => key(l.room) === key(name));
  const typed = name.trim();
  if (!locations.length && !typed) return null; // an empty row pushed the box off its label
  return (
    <div className="dir-field-row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
      {locations.length > 0 && (
        <Pick className="dir-select" aria-label="Saved venues" value={saved?.id ?? ''}
          onChange={e => { const v = locations.find(l => l.id === e.target.value); if (v) onPick(v.room, v.address ?? ''); }}>
          <option value="">Saved venues…</option>
          {locations.map(l => <option key={l.id} value={l.id}>{l.room}</option>)}
        </Pick>
      )}
      {typed && !saved && (
        <button type="button" className="dir-tool-btn" onClick={() => void addLocation({ room: typed, label: typed, ...(address.trim() ? { address: address.trim() } : {}) })}>
          Save as a venue
        </button>
      )}
      {saved && address.trim() && address.trim() !== (saved.address ?? '') && (
        <button type="button" className="dir-tool-btn" onClick={() => void updateLocation(saved.id, { address: address.trim() })}>
          Save this address for {saved.room}
        </button>
      )}
      {saved && (
        <button type="button" className="dir-tool-btn" onClick={() => void deleteLocation(saved.id)}>
          Remove {saved.room} from saved venues
        </button>
      )}
    </div>
  );
}
