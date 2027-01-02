import { useMemo, useState, type CSSProperties } from 'react';
import { BookOpen, ChevronRight } from 'lucide-react';
import { useEvents } from '../hooks/useEvents';
import { useRepertoire } from '../hooks/useRepertoire';
import { concertPieces } from '../personnel/concertRoster';
import { orgClock } from '../../shared/memberView';
import { ORG } from '../../org';
import { fmtShortDate } from '../../shared/dates';
import { formatTime } from '../utils';
import { PartRefused } from './playerPage';
import { partFileName } from './partStore';
import { buildBook, type Book, type HubPart } from './Setlists';

/**
 * Score books (#score-book): the conductor's part book. Every score posted
 * for a coming concert's pieces, in program order (`concertPieces`, the same
 * order a player's part book follows), read as ONE book in the Hub's reader.
 * Built by the setlist's own `buildBook`, so each page is its score's own
 * page and a mark made here is the same mark as on the score alone. A piece
 * the orchestra does not play (`tacet`) with no score posted keeps its place
 * with the part books' own TACET page, made here, which takes no marks.
 *
 * The office's library only (Library's `shelf`): those levels may read every
 * posted file. Nothing is stored: the book is made again each time it opens.
 */
export function ScoreBooks({ owner, uid, muted, fetchHubPart, onRead, onError }: {
  owner: string; uid: string; muted: CSSProperties;
  fetchHubPart?: (part: HubPart) => Promise<Uint8Array>;
  onRead: (book: Book) => void; onError: (text: string) => void;
}) {
  const { events } = useEvents({ types: ['Concert'] });
  const { pieces } = useRepertoire();
  const [building, setBuilding] = useState('');
  const { today } = orgClock(ORG.timezone);

  const books = useMemo(() => events
    .filter(e => e.status !== 'Cancelled' && e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''))
    .map(c => ({
      concert: c,
      scores: concertPieces(pieces, c).flatMap((p): HubPart[] => {
        const posted = (p.memberParts ?? []).filter(m => m.role === 'score').map(m => ({ path: m.path, label: m.label, piece: p.title, composer: p.composer, sha256: m.sha256 }));
        return posted.length || !p.tacet ? posted : [{ path: '', label: 'Tacet', piece: p.title, composer: p.composer }];
      }),
    }))
    .filter(b => b.scores.some(s => s.path)), [events, pieces, today]);

  if (!books.length) return null;

  // One score at a time (#reader-phone-memory; Grant, 2026-12-20: "open one score at a time"): a whole concert's
  // scores built into one book closed iPhone Safari. The reader's Setlist and its piece buttons open the others.
  // `still`: from inside the reader (SetlistRow in PartReader.tsx), which is asked before it is replaced and says what went wrong itself.
  async function open(b: typeof books[number], opener: HTMLElement, at = 0, still?: () => boolean): Promise<string | undefined> {
    const s = b.scores[at];
    const name = `${s.piece}: ${s.label}`;
    let bad: string | undefined;
    const fail = (text: string) => { if (still) bad = text; else onError(text); };
    onError('');
    setBuilding(b.concert.id);
    try {
      const key = `scores:${b.concert.id}:${at}`;
      const book: Book | null = !s.path
        ? { key, bytes: await (await import('./tacetPage')).tacetPdf(s.piece, s.composer), title: name, fileName: partFileName(s.piece, s.label), opener, marks: { ownerId: owner, parts: [] } }
        : await buildBook({
        owner, uid, key, name, fileName: partFileName(s.piece, s.label), opener, hubParts: [s], fetchHubPart,
        items: [{ k: 'part' as const, path: s.path, label: s.label, piece: s.piece }],
      });
      if (book && still && !still()) return undefined;
      if (book) onRead({ ...book, setlist: b.scores.map((x, j) => ({ title: x.piece, by: x.label, composer: x.composer, here: j === at, open: j === at ? undefined : ok => open(b, opener, j, ok) })) });
      else fail(`${name}: there is nothing in it to open.`);
    } catch (err) {
      if (err instanceof PartRefused) { fail(`${name}: ${err.message}`); return bad; }
      const which = err instanceof Error && err.cause ? `${err.message}: ` : '';
      fail(`${name}: ${which}this device has no copy of it, and the Hub did not answer. Check your internet and try again.`);
    } finally {
      setBuilding('');
    }
    return bad;
  }

  return (
    <div className="dir-library-lists">
      <div className="dir-member-sub">Score books</div>
      <p style={muted}>Every score posted for a coming concert, in program order. It opens one score at a time; Setlist and the arrows at the foot go to the others. Your marks are the same marks as on each score alone.</p>
      {/* One line per concert, the whole line opens its book (Grant, 2026-12-19: lists, not button piles). */}
      <ul className="dir-line-list">
        {books.map(b => (
          <li key={b.concert.id}>
            <button type="button" className="dir-line-item" disabled={building === b.concert.id} aria-label={`Open the score book for ${b.concert.title || 'the concert'}`} onClick={e => { void open(b, e.currentTarget); }}>
              <BookOpen size={18} aria-hidden />
              <span className="dir-line-text">
                <span className="dir-line-name">{b.concert.title || 'Concert'}</span>
                <span className="dir-line-meta">{building === b.concert.id ? 'Building…' : `${fmtShortDate(b.concert.date)}${b.concert.startTime ? `, ${formatTime(b.concert.startTime)}` : ''} · ${b.scores.length} ${b.scores.length === 1 ? 'score' : 'scores'}`}</span>
              </span>
              <ChevronRight size={18} aria-hidden className="dir-line-go" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
