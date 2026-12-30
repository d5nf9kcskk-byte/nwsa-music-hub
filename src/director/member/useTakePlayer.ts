import { useEffect, useState } from 'react';
import { takeBlob, type Take } from './takeStore';
import { NO_VIEW, makePlayer, type Player, type PlayerView } from './takePlayer';

/** A player for one take (#reader-takes) and what it is doing; null until its sound is read. The last answer: its sound is gone. */
export function useTakePlayer(take: Take | null): [Player | null, PlayerView, boolean] {
  const [player, setPlayer] = useState<Player | null>(null);
  const [view, setView] = useState<PlayerView>(NO_VIEW);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    if (!take) return;
    let dead = false, made: Player | null = null;
    takeBlob(take).then(b => {
      if (dead) return;
      if (!b.size) { setLost(true); return; }
      const from = take.offsetMs / 1000, to = take.ms / 1000;
      made = makePlayer(b, from, to, setView);
      setView({ ...NO_VIEW, at: from, from, to });
      setPlayer(made);
    }, () => { if (!dead) setLost(true); });
    return () => { dead = true; made?.close(); setPlayer(null); setLost(false); };
  }, [take]);
  return [player, view, lost];
}
