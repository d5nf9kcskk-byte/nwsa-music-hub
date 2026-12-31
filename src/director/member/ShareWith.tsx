import { useEffect, useId, useRef, useState } from 'react';
import type { Recording, RecordingShare } from '../../shared/libraryAudio';
import { postedParts } from './audioStore';
import { shareGroups, type PartGroup } from './soundRows';

/**
 * Who in the orchestra gets this recording (#reader-share): every part, whole
 * sections, or single parts, from the ones posted for its piece. It stands in
 * the Recordings card in place of the list. It only asks: the `memberLibrary`
 * function decides who may share, and every player is asked about again each
 * time they listen.
 */
export default function ShareWith({ recording, onShare, onBack }: {
  recording: Recording;
  /** null: stop sharing. */
  onShare: (share: RecordingShare | null) => Promise<void>;
  onBack: () => void;
}) {
  const { name, piece, share } = recording, about = useId();
  /** undefined: not read yet. null: it could not be. */
  const [groups, setGroups] = useState<PartGroup[] | null | undefined>(undefined);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // Escape goes back to the list, not out of the card. The keys rest on the card itself (ReaderSounds), so it is heard there, before the card's own.
  const me = useRef<HTMLDivElement>(null), back = useRef(onBack);
  useEffect(() => { back.current = onBack; });
  useEffect(() => {
    const card = me.current?.closest<HTMLElement>('[tabindex]');
    const heard = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); back.current(); } };
    card?.addEventListener('keydown', heard, true);
    return () => card?.removeEventListener('keydown', heard, true);
  }, []);
  useEffect(() => {
    let on = true;
    postedParts(piece).then(p => {
      if (!on) return;
      const found = shareGroups(p), every = found.flatMap(g => g.parts);
      setGroups(found);
      // What is shared now, less any part that is no longer posted.
      setChosen(new Set(!share ? [] : 'all' in share ? every : every.filter(l => share.parts.includes(l))));
    }, () => { if (on) setGroups(null); });
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once as it opens: a choice half made is not swept away by the row changing under it
  }, [piece]);

  const every = (groups ?? []).flatMap(g => g.parts), all = every.length > 0 && chosen.size === every.length;
  const box = (label: string, parts: string[], sub = false) => {
    const n = parts.filter(p => chosen.has(p)).length;
    return (
      <label key={label} className={`tick-row${sub ? ' dir-reader-share-part' : ''}`}>
        <input type="checkbox" className="tick" checked={n === parts.length} ref={el => { if (el) el.indeterminate = n > 0 && n < parts.length; }}
          onChange={e => { const next = new Set(chosen); for (const p of parts) if (e.target.checked) next.add(p); else next.delete(p); setChosen(next); }} />
        {sub ? label : <b>{label}</b>}
      </label>
    );
  };
  const send = async (to: RecordingShare | null) => { if (busy) return; setBusy(true); await onShare(to); setBusy(false); };
  return (
    <div ref={me} className="dir-reader-share" role="group" aria-labelledby={about}>
      <p id={about}><b>Share “{name}” with the orchestra</b></p>
      <p>Players find it in Recordings with this piece. No email or alert is sent.</p>
      <p>Share only a recording the orchestra may use, such as one of our own or one we have permission to share.</p>
      {groups === undefined ? <p>Looking…</p>
        : !groups ? <p role="alert">The parts of this piece could not be read just now. Check the connection.</p>
          : !every.length ? <p>No parts are posted for this piece, so there is nobody to share it with yet.</p>
            : <div className="dir-reader-share-parts">
              {box('All parts', every)}
              {groups.map(g => (g.parts.length === 1 ? box(g.name === 'Score' ? 'Score (the conductor)' : g.parts[0], g.parts)
                : <div key={g.name} role="group" aria-label={g.name}>{box(g.name, g.parts)}{g.parts.map(p => box(p, [p], true))}</div>))}
            </div>}
      <div className="dir-reader-tool-row dir-reader-share-foot">
        <button type="button" onClick={onBack}>Back</button>
        {share && <button type="button" aria-disabled={busy || undefined} onClick={() => { void send(null); }}>Stop sharing</button>}
        {every.length > 0 && <button type="button" className="dir-reader-share-go" aria-disabled={busy || !chosen.size || undefined}
          onClick={() => { if (chosen.size) void send(all ? { all: true } : { parts: every.filter(p => chosen.has(p)) }); }}>
          {busy ? 'Saving…' : !chosen.size ? 'Choose the parts' : all ? `Share with all ${every.length} parts` : `Share with ${chosen.size} part${chosen.size === 1 ? '' : 's'}`}</button>}
      </div>
    </div>
  );
}
