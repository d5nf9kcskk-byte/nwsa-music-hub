import { BookOpen } from 'lucide-react';
import { bookCount, type BookRow, type bookWords } from './playerPage';
import './concertBooks.css';

/**
 * The concert book (#concert-book): every part a player plays on one call, in
 * its order, as one book (MemberApp's openBook). Grant, 2026-12-19: "If I
 * didn't know what it was I wouldn't know to use that to see every piece."
 * So it is named for what is in it ("All my music"), it shows its contents
 * before it opens, and it is the same button wherever it is: the Next call
 * card, the stage card on concert night, and the top of each concert in My
 * parts (Grant, 2026-12-19: "Put that button at the top of that list").
 */
type Words = ReturnType<typeof bookWords>;

/** The one button that opens a whole book. `forWhat`: the call it belongs to, when the card it sits on is another call's. */
export function BookButton({ words, rows, busy, onOpen, forWhat, className }: {
  words: Words; rows: readonly BookRow[]; busy: boolean; onOpen: (el: HTMLElement) => void; forWhat?: string; className?: string;
}) {
  return (
    <button type="button" className={`dir-member-stage-book${className ? ` ${className}` : ''}`} disabled={busy} onClick={e => onOpen(e.currentTarget)}>
      <BookOpen size={20} aria-hidden />
      <span>{busy ? words.busy : words.open}</span>
      <small>{forWhat ? `${forWhat}: ` : ''}{bookCount(rows, words.order)}</small>
    </button>
  );
}
