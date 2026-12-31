import { useEffect, useEffectEvent, useState } from 'react';
import { takeBlob, type Take } from './takeStore';
import { NO_VIEW, makePlayer, type Player, type PlayerView } from './takePlayer';

/** A player for any recording (#reader-takes) and what it is doing; null until its sound is read. The last answer: its sound could not be had.
 *  `key` says which recording it is: a new one, a new player; null, none. `from` and `to`: the part of it that is music. */
export function usePlayer(load: () => Promise<Blob>, key: string | number | null, from = 0, to = Infinity): [Player | null, PlayerView, boolean] {
  const [player, setPlayer] = useState<Player | null>(null);
  const [view, setView] = useState(NO_VIEW);
  const [lost, setLost] = useState(false);
  const read = useEffectEvent(() => load());
  const make = useEffectEvent((b: Blob) => { setView({ ...NO_VIEW, at: from, from, to: Number.isFinite(to) ? to : 0 }); return makePlayer(b, from, to, setView); });
  useEffect(() => {
    if (key === null) return;
    let dead = false, made: Player | null = null;
    read().then(b => {
      if (dead) return;
      if (!b.size) { setLost(true); return; }
      made = make(b);
      setPlayer(made);
    }, () => { if (!dead) setLost(true); });
    return () => { dead = true; made?.close(); setPlayer(null); setLost(false); setView(NO_VIEW); };
  }, [key]);
  return [player, view, lost];
}

/** The same, for one take: the count before it is not played. */
export const useTakePlayer = (take: Take | null) =>
  usePlayer(() => takeBlob(take!), take && `${take.piece} ${take.at}`, take ? take.offsetMs / 1000 : 0, take ? take.ms / 1000 : undefined);
