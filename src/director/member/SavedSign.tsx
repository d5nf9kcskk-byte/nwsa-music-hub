import { useEffect, useState } from 'react';
import { AlertTriangle, Check, CloudOff, CloudUpload } from 'lucide-react';
import { persisting } from '../firebase';
import { picturesLeft } from './markImages';
import { forgetLost, watchSaved, type Saved } from './saved';
import './savedSign.css';

const LOST = 'Something you wrote or changed did not reach the Hub and was taken off. Look over your marks and bookmarks, and do it again.';
const WORDS: Record<Saved, string> = { saved: 'Saved', saving: 'Saving…', waiting: 'Waiting for a signal', late: 'Not saved yet', shut: 'Not saved yet. Close the Hub and open it again.', lost: 'Some of it was not saved' };
const ICON = { saved: Check, saving: CloudUpload, waiting: CloudOff, late: CloudOff, shut: CloudOff, lost: AlertTriangle };
/** A device that keeps nothing of its own (firestoreCache.ts) loses what waits when the page is closed. */
const wordsFor = (s: Saved) => WORDS[s] + ((s === 'waiting' || s === 'late') && !persisting ? '. Keep this open.' : '');

/** Over the page at the top left (#reader-saved): whether everything this person wrote is on the Hub. Nothing until that is known. */
export default function SavedSign({ owner, onLost }: { owner: string; onLost: (note: string) => void }) {
  const [at, setAt] = useState<Saved | null>(null);
  useEffect(() => watchSaved(owner, picturesLeft, setAt), [owner]);
  const Icon = at && ICON[at];
  const inside = at && Icon && <><span className="dir-part-reader-saved-dot"><Icon size={14} strokeWidth={3} aria-hidden /></span>{wordsFor(at)}</>;
  return (
    // Said aloud only when something is wrong: "Saved" after every mark would talk over the music.
    <div className="dir-part-reader-saved" data-saved={at ?? undefined} role="status" aria-live={at && at !== 'saved' && at !== 'saving' ? 'polite' : 'off'}>
      {at === 'lost' ? <button type="button" onClick={() => { forgetLost(owner); onLost(LOST); }}>{inside}</button> : at && <p>{inside}</p>}
    </div>
  );
}
