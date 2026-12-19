import { useId, type ReactNode } from 'react';
import { BookOpen, Check, ChevronRight } from 'lucide-react';
import { bookCount, bookPieces, bookPreview, TACET_ROW, type BookRow, type bookWords } from './playerPage';
import './concertBooks.css';

/**
 * The concert book (#concert-book): every part a player plays on one call, in
 * its order, as one book (MemberApp's openBook). Grant, 2026-12-19: "If I
 * didn't know what it was I wouldn't know to use that to see every piece."
 * So it is named for what is in it ("All my music"), it shows its contents
 * before it opens, and it is the same button wherever it is: the Next call
 * card, the stage card on concert night, and the top of My parts.
 */
type Words = ReturnType<typeof bookWords>;

/** Under the book's own line: the list is a way in, not only a list. */
const BOOK_TAP = 'Tap a piece to open the book at it.';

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

/** Under a button with no room for the list: the pieces, by name, in order. Each name opens the book
 *  at that piece's first page, as My parts' list does (Grant, 2026-12-19: tapping a piece did nothing). */
export function BookPreview({ rows, busy, onOpen }: { rows: readonly BookRow[]; busy: boolean; onOpen: (el: HTMLElement, from: number) => void }) {
  return (
    <ul className="dir-member-book-preview" role="list" aria-label="Open the book at a piece">
      {bookPreview(rows).map(p => (
        <li key={p.key}><button type="button" disabled={busy} onClick={e => onOpen(e.currentTarget, p.from)}>{p.name}</button></li>
      ))}
    </ul>
  );
}

/** A whole book in My parts: what it is, what is in it, whether this device holds it, and the button. `children`: the download line. */
export function BookCard({ title, when, words, rows, busy, onOpen, children }: {
  title: string; when?: string; words: Words; rows: readonly BookRow[]; busy: boolean; onOpen: (el: HTMLElement, from?: number) => void; children?: ReactNode;
}) {
  const id = useId();
  return (
    <article className="dir-member-book" aria-labelledby={id}>
      <p className="dir-member-book-name"><BookOpen size={15} aria-hidden /> {words.name}</p>
      <h3 id={id} className="dir-member-book-title">{title}{when ? <span>{when}</span> : null}</h3>
      <p className="dir-member-book-line">{words.line} {BOOK_TAP}</p>
      {/* Each piece opens the book at its own first page (Grant, 2026-12-19: "when I tap on it, nothing happens"). */}
      <ol className="dir-member-book-list" role="list" aria-label="In this book">
        {bookPieces(rows).map(p => (
          <li key={p.key} className={p.tacet ? 'is-tacet' : undefined}>
            <button type="button" className="dir-member-book-row" disabled={busy} onClick={e => onOpen(e.currentTarget, p.from)}>
              <span className="dir-member-book-piece">{p.pieceTitle}</span>
              <span className="dir-member-book-parts">
                {p.tacet ? <span>{TACET_ROW}</span> : p.parts.map(r => (
                  <span key={r.key}>
                    {r.label}
                    {r.state === 'saved' && <span className="dir-member-book-kept" role="img" aria-label="On this device" title="Stored and checked on this device: it opens with no internet"><Check size={13} aria-hidden /></span>}
                    {r.state === 'updated' && <span className="dir-member-book-new">Updated</span>}
                  </span>
                ))}
              </span>
              <ChevronRight className="dir-member-book-go" size={18} aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      <BookButton words={words} rows={rows} busy={busy} onOpen={onOpen} />
      {children}
    </article>
  );
}
