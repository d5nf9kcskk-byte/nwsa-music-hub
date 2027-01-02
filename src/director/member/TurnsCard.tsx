import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { dropLine, moveLine, type At } from './follow';
import { clock } from './recorder';
import type { Follow } from './useFollow';
import './turnsCard.css';

/** How far one press of Earlier or Later moves a turn, in the recording's seconds. */
const NUDGE = 0.5;

/** The turns of the recording in the bar (#reader-follow): remember them, and each one by hand. The timeline has the same ones as lines. */
export default function TurnsCard({ follow, from, to, say, onStart }: {
  follow: Follow;
  /** Where the music starts and ends in the file (0: not known yet): a take's count is before it. */
  from: number; to: number;
  /** A page of the part as the reader says it. */
  say: (at: At) => number;
  onStart: () => void;
}) {
  const { lines, known, may, on, undo, useOther } = follow;
  // A button that went with what it did (Delete, Undo) leaves the keys on the page, where Escape shuts the part: the card takes them.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (document.activeElement === document.body) box.current?.closest<HTMLElement>('[tabindex]')?.focus({ preventScroll: true }); });
  const at = (s: number) => clock(Math.max(0, s - from) * 1000);
  return (
    <div ref={box} className="dir-reader-turns">
      <div className="dir-reader-pitch-head"><b>Page turns</b></div>
      {!may ? <p>This page has no music on it. Turn to a page of your part first.</p>
        : !known ? <p role="alert">Your saved settings for this part have not loaded yet. Open it once with internet, then remember your turns.</p>
          : <>
            <p>{useOther ? 'You made the page turns of this recording on another copy of this part, where a page may have been other music. Use them here if the pages are the same, or remember them again.' : lines.length ? 'The pages turn at the lines on the timeline. Drag a line to move it. A turn you make yourself always counts first.'
              : 'Play the recording and turn the pages as you listen. The reader remembers each turn, and next time the pages turn by themselves. Only you have these turns.'}</p>
            <div className="dir-reader-tool-row">
              {useOther && <button type="button" onClick={useOther}>Use them here</button>}
              <button type="button" className="dir-reader-tool-go" aria-pressed={on} onClick={on ? () => follow.finish() : onStart}>{on ? 'Stop remembering' : lines.length ? 'Remember again from here' : 'Remember my page turns'}</button>
            </div>
            {on && <p role="status">Remembering. Turn the pages as you listen.</p>}
            {!on && lines.length > 0 && <>
              <ul aria-label="Page turns">{lines.map((l, i) => {
                const name = `page ${say(l)}, at ${at(l.s)}`;
                return (
                  <li key={i}>
                    <span><b>Page {say(l)}</b> <output aria-live="polite">{at(l.s)}</output></span>
                    <button type="button" aria-label={`Earlier: ${name}`} title="Half a second earlier" onClick={() => follow.set(moveLine(lines, i, Math.max(from, l.s - NUDGE), to))}><ChevronLeft size={20} aria-hidden /></button>
                    <button type="button" aria-label={`Later: ${name}`} title="Half a second later" onClick={() => follow.set(moveLine(lines, i, l.s + NUDGE, to))}><ChevronRight size={20} aria-hidden /></button>
                    <button type="button" aria-label={`Delete: ${name}`} title="Delete this turn" onClick={() => follow.set(dropLine(lines, i))}><Trash2 size={20} aria-hidden /></button>
                  </li>
                );
              })}</ul>
            </>}
            {!on && (lines.length > 0 || undo) && <div className="dir-reader-tool-row">
              {undo && <button type="button" onClick={undo}>Undo</button>}
              {lines.length > 0 && <button type="button" onClick={() => follow.set([])}>Delete all turns</button>}
            </div>}
          </>}
    </div>
  );
}
