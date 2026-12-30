import { useEffect, useState } from 'react';
import { takeBlob, type Take } from './takeStore';
import { makePlayer, type Player, type PlayerView } from './takePlayer';

/** A player for one take (#reader-takes) and what it is doing; null until its sound is read. The last answer: its sound is gone. */
export function useTakePlayer(take: Take | null): [Player | null, PlayerView, boolean] {
  const [player, setPlayer] = useState<Player | null>(null);
  const [view, setView] = useState<PlayerView>({ playing: false, at: 0, loop: false, trouble: '' });
  const [lost, setLost] = useState(false);
  useEffect(() => {
    if (!take) return;
    let dead = false, made: Player | null = null;
    takeBlob(take).then(b => {
      if (dead) return;
      if (!b.size) { setLost(true); return; }
      made = makePlayer(b, take.offsetMs / 1000, take.ms / 1000, setView);
      setView({ playing: false, at: take.offsetMs / 1000, loop: false, trouble: '' });
      setPlayer(made);
    }, () => { if (!dead) setLost(true); });
    return () => { dead = true; made?.close(); setPlayer(null); setLost(false); };
  }, [take]);
  return [player, view, lost];
}
