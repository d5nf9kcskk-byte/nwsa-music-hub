/**
 * The two ways into Ask (#ask), and the turn-taking of the search box. Small
 * on purpose: this is the only part of Ask in the public site's first
 * download. The engine and the answers load when the search opens
 * (AskPanel, through lazy() in SearchOverlay).
 */
import { useEffect, useState } from 'react';
import type { AskReading } from '../../shared/ask/parse';

export const ASK_LOOKING = { en: 'Looking…', es: 'Buscando…' };
export const ASK_PLACEHOLDER = { en: 'Ask a question, or search…', es: 'Haz una pregunta, o busca…' };

/** How long somebody has to stop typing before the question is answered.
 *  Answering on every keystroke flickers: "fri" is Friday, "frid" nothing. */
const PAUSE_MS = 700;

export interface AskTurn {
  /** What is in the box, and settled. */
  text: string;
  /** The reading of the chip that was tapped; null for typed words. */
  reading: AskReading | null;
  /** Asked for with Go or a chip, not only a pause in the typing. */
  sure: boolean;
}

/** The question being answered: what is in the box, once it has settled.
 *  null while somebody is still typing. */
export function useAskTurn(query: string): [AskTurn | null, (text: string, reading?: AskReading) => void] {
  const [turn, setTurn] = useState<AskTurn | null>(null);
  const text = query.trim();
  const settled = turn?.text === text ? turn : null;
  const waiting = !!text && !settled;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setTurn({ text, reading: null, sure: false }), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text, waiting]);
  return [text ? settled : null, (said, reading) => setTurn({ text: said.trim(), reading: reading ?? null, sure: true })];
}
