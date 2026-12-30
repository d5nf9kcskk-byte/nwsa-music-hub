import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Pause, Pencil, Play, Share, Trash2 } from 'lucide-react';
import { downloadPart, isTouch, sharePart } from './partHandOver';
import { clock } from './recorder';
import { deleteTake, listTakes, renameTake, takeBlob, takeFileName, takeName, type Take } from './takeStore';
import './readerTools.css';
import './readerTakes.css';

/** The player's own name for a take (#reader-takes). Kept when the box is left, on Enter, and when it goes with a name still in it. */
export function TakeNameBox({ take, onDone, focus }: { take: Take; /** Left. `named`: the name changed. */ onDone?: (named: boolean) => void; focus?: boolean }) {
  const typed = useRef(take.name ?? ''), kept = useRef(take.name ?? '');
  const box = useRef<HTMLInputElement>(null);
  const keep = async () => {
    const name = typed.current;
    if (name === kept.current) return false;
    kept.current = name;
    return renameTake(take, name).catch(() => false);
  };
  const last = useEffectEvent(() => { void keep(); });
  // Allowed to scroll: a phone's keyboard would cover it.
  useEffect(() => { if (focus) box.current?.focus(); return () => last(); }, [focus]);
  const done = () => { void keep().then(named => onDone?.(named)); };
  return (
    <input ref={box} type="text" className="dir-reader-rec-name" defaultValue={take.name ?? ''} placeholder={takeName({ at: take.at })} aria-label="Title of this recording" maxLength={80} autoComplete="off" enterKeyHint="done"
      onChange={e => { typed.current = e.target.value; }} onBlur={done}
      onKeyDown={e => {
        // Its keys are its own: the reader turns pages with some of them, and shuts the card on Escape.
        e.stopPropagation();
        if (e.key === 'Escape') typed.current = kept.current;
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
      }} />
  );
}

/**
 * The player's own takes of one piece (#reader-takes), newest first: play,
 * name, share, delete. A list and nothing else: who plays the sound is the
 * card it is in, so any list of recordings can show it.
 */
export default function TakeRows({ uid, piece, open, playing, version, onPlay, onGone }: {
  uid: string;
  piece: string;
  /** The take on the player, by its `at`, and whether it sounds now. */
  open: number | null;
  playing: boolean;
  /** Changed whenever the list should be read again. */
  version: number;
  onPlay: (take: Take) => void;
  onGone?: (take: Take) => void;
}) {
  const [list, setList] = useState<Take[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [naming, setNaming] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  const [again, setAgain] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  /** A file ready to share, kept for a second tap: a device may refuse the first as too long ago. */
  const ready = useRef<{ at: number; file: File } | null>(null);
  useEffect(() => {
    let dead = false;
    listTakes(uid, piece).then(l => { if (!dead) { setList(l); setFailed(false); } }, () => { if (!dead) setFailed(true); });
    return () => { dead = true; };
  }, [uid, piece, version, again]);

  const share = async (take: Take) => {
    setSaid('');
    try {
      const name = takeFileName(take);
      if (ready.current?.at !== take.at || ready.current.file.name !== name) ready.current = { at: take.at, file: new File([await takeBlob(take)], name, { type: take.type.split(';')[0] }) };
      const { file } = ready.current;
      if (!file.size) { setSaid('This recording could not be read.'); return; }
      const did = await sharePart(file);
      if (did === 'again') { setSaid('Ready. Tap Share once more.'); return; }
      ready.current = null;
      if (did) return;
      if (isTouch()) setSaid('This device cannot share a recording.'); else downloadPart(file);
    } catch { setSaid('This recording could not be read. Close the Hub\'s other tabs, then try again.'); }
  };
  const drop = async (take: Take) => {
    if (!window.confirm(`Delete “${takeName(take)}”? It cannot be brought back.`)) return;
    setSaid('');
    try { await deleteTake(take); } catch { setSaid('It could not be deleted. Try again.'); return; }
    setAgain(n => n + 1);
    onGone?.(take);
    // The button just pressed goes with its row: the keyboard stays in the list.
    root.current?.focus({ preventScroll: true });
  };

  return (
    <div ref={root} tabIndex={-1} className="dir-reader-takes" role="group" aria-label="Recorded on this device">
      {failed ? <p role="alert">Your recordings could not be read. Close the Hub's other tabs, then open this again.</p>
        : list && !list.length ? <p>No recordings of this piece yet.</p>
        : <ul>{list?.map(take => {
          const on = open === take.at && playing, name = takeName(take);
          return (
            <li key={take.at} data-open={open === take.at || undefined}>
              <button type="button" onClick={() => onPlay(take)} aria-label={`${on ? 'Pause' : 'Play'} ${name}`} title={on ? 'Pause' : 'Play'}>{on ? <Pause size={20} aria-hidden /> : <Play size={20} aria-hidden />}</button>
              {naming === take.at
                ? <TakeNameBox take={take} focus onDone={named => { setNaming(null); if (named) setAgain(n => n + 1); }} />
                : <span>{name}<small>{clock(take.ms - take.offsetMs)}{take.name ? ` · ${takeName({ at: take.at }).slice(5)}` : ''}</small></span>}
              <button type="button" onClick={() => setNaming(take.at)} aria-label={`Name ${name}`} title="Name"><Pencil size={18} aria-hidden /></button>
              <button type="button" onClick={() => { void share(take); }} aria-label={`Share ${name}`} title="Share"><Share size={18} aria-hidden /></button>
              <button type="button" className="dir-reader-rec-drop" onClick={() => { void drop(take); }} aria-label={`Delete ${name}`} title="Delete"><Trash2 size={18} aria-hidden /></button>
            </li>
          );
        })}</ul>}
      <p role="status">{said}</p>
    </div>
  );
}
