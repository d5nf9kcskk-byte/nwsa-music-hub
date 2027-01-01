/**
 * The Venue address field, with address suggestions as you type (#venue-search).
 *
 * Google Places Autocomplete (New), called straight from the browser over REST
 * (places.googleapis.com answers CORS for the Hub's origins), not the Maps
 * JavaScript library: one text box does not need a 200 KB loader. Picked from
 * Google because every "Get directions" link the Hub builds already goes to
 * Google Maps, so a picked address resolves the same way there.
 *
 * Four promises:
 *  - It is still a plain text box. No key in the build, offline, a quota
 *    error, a room Google has never heard of: the director types and saves
 *    exactly as before. Every failure is silent and leaves the typed text.
 *  - Billing stays in the SESSION model: one random token covers the typing
 *    and the one Place Details call a pick makes, then a fresh token starts.
 *    Details asks for `formattedAddress` only, the Essentials tier;
 *    adding displayName would move every pick up to Pro.
 *  - Suggestions lean toward the org's own area (`ORG.placesBias`) and the US.
 *  - "Google Maps" sits under the suggestions, as Google's policy for
 *    predictions shown without a map requires (text form, unmodified, one
 *    line, translate="no", Roboto 400, #5E5E5E or white).
 *
 * The key is VITE_PLACES_API_KEY, a browser key restricted to Places API (New)
 * and to the Hub's own origins. It is not a secret in the bundle; the
 * restrictions are what protect it.
 */
import { LineBox } from '../../shared/LineBox';
import { useEffect, useId, useRef, useState } from 'react';
import { ORG } from '../../org';

const KEY: string | undefined = import.meta.env.VITE_PLACES_API_KEY || undefined;
const API = 'https://places.googleapis.com/v1/';
const MIN_CHARS = 3;
const DEBOUNCE_MS = 250;

interface Suggestion { placeId: string; main: string; secondary: string; full: string }

async function fetchSuggestions(input: string, sessionToken: string, signal: AbortSignal): Promise<Suggestion[]> {
  const bias = ORG.placesBias;
  const res = await fetch(`${API}places:autocomplete`, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': KEY!,
      'X-Goog-FieldMask': 'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat',
    },
    body: JSON.stringify({
      input,
      sessionToken,
      languageCode: 'en',
      includedRegionCodes: ['us'],
      ...(bias ? { locationBias: { circle: { center: { latitude: bias.lat, longitude: bias.lng }, radius: bias.radiusMeters } } } : {}),
    }),
  });
  if (!res.ok) return [];
  const data = await res.json() as {
    suggestions?: { placePrediction?: { placeId?: string; text?: { text?: string };
      structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } } } }[];
  };
  return (data.suggestions ?? []).flatMap(s => {
    const p = s.placePrediction;
    if (!p?.placeId || !p.text?.text) return [];
    return [{
      placeId: p.placeId,
      full: p.text.text,
      main: p.structuredFormat?.mainText?.text ?? p.text.text,
      secondary: p.structuredFormat?.secondaryText?.text ?? '',
    }];
  });
}

async function fetchAddress(placeId: string, sessionToken: string): Promise<string | null> {
  const res = await fetch(`${API}places/${encodeURIComponent(placeId)}?sessionToken=${encodeURIComponent(sessionToken)}`, {
    headers: { 'X-Goog-Api-Key': KEY!, 'X-Goog-FieldMask': 'formattedAddress' },
  });
  if (!res.ok) return null;
  const data = await res.json() as { formattedAddress?: string };
  return data.formattedAddress?.replace(/, USA$/, '') || null;
}

const newToken = () => crypto.randomUUID();

export default function VenueAddressInput({ value, onChange, placeholder }: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const listId = useId();
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // Only text the director TYPED searches; a pick filling the box must not
  // reopen the list on its own address.
  const [query, setQuery] = useState<string | null>(null);
  const token = useRef(newToken());

  useEffect(() => {
    if (!KEY || query === null || query.trim().length < MIN_CHARS) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetchSuggestions(query.trim(), token.current, ctl.signal)
        .then(s => { setItems(s); setActive(-1); setOpen(true); })
        .catch(() => { /* offline, aborted, refused: the box still types */ });
    }, DEBOUNCE_MS);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [query]);

  const pick = (s: Suggestion) => {
    const session = token.current;
    token.current = newToken();
    setOpen(false);
    setItems([]);
    setQuery(null);
    // Fill at once with what the list showed, then upgrade it to the street
    // address. A failed lookup keeps the suggestion's text, never a blank.
    onChange(s.full);
    fetchAddress(s.placeId, session).then(a => { if (a) onChange(a); }).catch(() => {});
  };

  const showing = open && items.length > 0;

  return (
    <div className="dir-addr">
      <LineBox
        className="dir-input"
        value={value}
        onChange={e => {
          const v = e.target.value;
          onChange(v);
          setQuery(v);
          if (v.trim().length < MIN_CHARS) setItems([]);
        }}
        onKeyDown={e => {
          if (!showing) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => (i + 1) % items.length); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => (i <= 0 ? items.length - 1 : i - 1)); }
          else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(items[active]); }
          // Escape closes the LIST, not the form: useModalA11y listens on
          // document, so stop it there or the whole Edit Event goes too.
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); }
        }}
        onBlur={() => setOpen(false)}
        onFocus={() => { if (items.length) setOpen(true); }}
        placeholder={placeholder}
        autoComplete="off"
        role={KEY ? 'combobox' : undefined}
        aria-autocomplete={KEY ? 'list' : undefined}
        aria-expanded={KEY ? showing : undefined}
        aria-controls={KEY ? listId : undefined}
        aria-activedescendant={showing && active >= 0 ? `${listId}-${active}` : undefined}
      />
      {showing && (
        <div className="dir-fm-panel dir-addr-panel">
          <ul id={listId} role="listbox" aria-label="Address suggestions">
            {items.map((s, i) => (
              <li
                key={s.placeId}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={`dir-fm-opt dir-addr-opt${i === active ? ' active' : ''}`}
                // mousedown, not click: keeps focus in the box so its blur
                // does not close the list before the pick lands.
                onMouseDown={e => { e.preventDefault(); pick(s); }}
                onMouseEnter={() => setActive(i)}
              >
                <span className="dir-addr-main">{s.main}</span>
                {s.secondary && <span className="dir-addr-sub">{s.secondary}</span>}
              </li>
            ))}
          </ul>
          <div className="dir-addr-credit" translate="no">Google Maps</div>
        </div>
      )}
    </div>
  );
}
