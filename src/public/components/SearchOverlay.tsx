import './searchOverlay.css';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  Search, X, CalendarDays, Music, Megaphone, Users, ClipboardCheck,
} from 'lucide-react';
import { usePublicEvents } from '../hooks/usePublicEvents';
import { useRepertoire } from '../../director/hooks/useRepertoire';
import { useAnnouncements, useMinuteTick } from '../../director/hooks/useAnnouncements';
import { useEnsembles } from '../../director/hooks/useEnsembles';
import { useAssignments } from '../../director/hooks/useAssignments';
import { formatDate, formatTimeRange, todayStr, pieceEnsembleIds, ensembleDisplayName, isPublished } from '../../director/utils';
import type { CalendarEvent, Ensemble } from '../../director/types';
import { searchEgg } from '../../shared/whimsy';
import { getLang, t, useLang } from '../../shared/i18n';
import { ASK_LOOKING, ASK_PLACEHOLDER, useAskTurn } from '../ask/askEntry';

// Build-time literal (vite.config.ts `define`), as in DirectorApp.tsx.
declare const __ORG_PERSONNEL__: boolean;

/** Ask (#ask), school builds only: the engine and its listeners load when the
 *  search opens. If that download fails, the search is the one it always was. */
const AskPanel = __ORG_PERSONNEL__ ? null : lazy(() => import('../ask/AskPanel').catch(() => { askFailed = true; return { default: PlainSearch }; }));
let askFailed = false;
function PlainSearch({ query, hasMatches }: { query: string; hasMatches: boolean }): ReactNode {
  const q = query.trim();
  return q.length >= 2 && !hasMatches ? <div className="pub-search-empty">{t('search.noMatches', { q })}</div> : null;
}

/* ── Tiny fuzzy-search util ──────────────────────────────────────────────
 * Diacritic-stripped, case-insensitive matching: every whitespace-separated
 * query token must appear in the text. Tokens that land on a word start
 * score higher than mid-word substring hits, and a hit at the very start of
 * the text scores highest. Returns 0 for "no match".
 */
export function normalizeText(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function scoreMatch(query: string, text?: string): number {
  if (!text) return 0;
  const t = normalizeText(text);
  const tokens = normalizeText(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 0;
  let total = 0;
  for (const tok of tokens) {
    const idx = t.indexOf(tok);
    if (idx === -1) return 0;
    const wordStart = idx === 0 || /[^a-z0-9]/.test(t[idx - 1]);
    total += (wordStart ? 3 : 1) + (idx === 0 ? 1 : 0);
  }
  return total;
}

/** Rank a list by its best-scoring field (first field is weighted as the title). */
export function rankMatches<T>(
  list: T[],
  query: string,
  fields: (item: T) => (string | undefined)[],
  max = 8,
  tieBreak?: (a: T, b: T) => number,
): T[] {
  const scored: { item: T; score: number }[] = [];
  for (const item of list) {
    let best = 0;
    fields(item).forEach((f, i) => {
      const s = scoreMatch(query, f) * (i === 0 ? 2 : 1);
      if (s > best) best = s;
    });
    if (best > 0) scored.push({ item, score: best });
  }
  scored.sort((a, b) => b.score - a.score || (tieBreak ? tieBreak(a.item, b.item) : 0));
  return scored.slice(0, max).map(s => s.item);
}

/* ── Overlay ─────────────────────────────────────────────────────────── */

interface ResultItem {
  key: string;
  label: string;
  sub?: string;
  to: string;
}

interface ResultGroup {
  label: string;
  Icon: typeof Search;
  items: ResultItem[];
}

interface SearchOverlayProps {
  open: boolean;
  onClose: () => void;
}

function eventLabel(e: CalendarEvent, ensembleMap: Record<string, Ensemble>): string {
  if (e.title) return e.title;
  const names = e.ensembleIds.map(id => ensembleDisplayName(ensembleMap[id])).filter(Boolean).join(', ');
  return names ? (__ORG_PERSONNEL__ ? `${names}: ${e.type}` : `${e.type} — ${names}`) : e.type;
}

/**
 * Personnel builds (#player-search): a hit with a #hash scrolls to that post.
 * The router scrolls to a hash only if the element is already drawn, and the
 * announcements arrive after the page does, so look for a few seconds.
 */
function revealAnchor(to: string) {
  const id = to.split('#')[1];
  let tries = 0;
  const look = () => {
    const el = id ? document.getElementById(id) : null;
    if (el) el.scrollIntoView({ block: 'center' });
    else if (id && ++tries < 50) setTimeout(look, 100);
  };
  setTimeout(look, 0);
}

/**
 * Find Anything (#4): full-screen public search across events, repertoire,
 * announcements, ensembles, and assignments. Mounted only while open, so the
 * Firestore listeners it needs are live only during a search.
 */
export function SearchOverlay({ open, onClose }: SearchOverlayProps) {
  if (!open) return null;
  return <SearchOverlayInner onClose={onClose} />;
}

function SearchOverlayInner({ onClose }: { onClose: () => void }) {
  const lang = useLang();
  const navigate = useNavigate();
  const { events } = usePublicEvents();
  const { pieces } = useRepertoire();
  const { announcements } = useAnnouncements();
  const { ensembles } = useEnsembles();
  const { assignments } = useAssignments();
  // Scheduled posts stay out of public search until they publish — this
  // overlay is on the public site, so it must honor the same embargo as
  // every other announcement surface.
  const tick = useMinuteTick();
  const publishedAnnouncements = useMemo(
    () => announcements.filter(a => !a.publishAt || a.publishAt <= tick),
    [announcements, tick],
  );
  const publishedAssignments = useMemo(
    () => assignments.filter(a => isPublished(a, tick)),
    [assignments, tick],
  );

  const [query, setQuery] = useState('');
  // With Ask, Enter asks the question until an arrow key picks a result.
  const [active, setActive] = useState(__ORG_PERSONNEL__ ? 0 : -1);
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const ask = __ORG_PERSONNEL__ ? null : useAskTurn(query);
  const listRef = useRef<HTMLDivElement>(null);

  // Escape closes; lock body scroll while open.
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose(); }
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const ensembleMap = useMemo(() => {
    const m: Record<string, Ensemble> = {};
    ensembles.forEach(e => { m[e.id] = e; });
    return m;
  }, [ensembles]);

  const q = query.trim();

  const groups = useMemo<ResultGroup[]>(() => {
    if (q.length < 2) return [];
    const today = todayStr();
    const out: ResultGroup[] = [];

    // Events: upcoming first among equal scores. A personnel org also reads
    // the words a player looks for the night before (#player-search): the
    // notes, the dress, the address and the call time.
    const evs = rankMatches(events, q, e => (__ORG_PERSONNEL__
      ? [e.title, e.type, e.location, e.notes, e.dress, e.venueAddress, e.callTime && `Call ${formatTimeRange(e.callTime)}`]
      : [e.title, e.type, e.location]), 8, (a, b) => {
      const aUp = a.date >= today;
      const bUp = b.date >= today;
      if (aUp !== bUp) return aUp ? -1 : 1;
      return aUp ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
    });
    if (evs.length) {
      out.push({
        label: t('cal.events'), Icon: CalendarDays,
        items: evs.map(e => ({
          key: `ev-${e.id}`,
          label: eventLabel(e, ensembleMap),
          sub: [
            formatDate(e.date, { weekday: 'short', month: 'short', day: 'numeric' }),
            formatTimeRange(e.startTime, e.endTime),
            e.location,
          ].filter(Boolean).join('\u00a0· '),
          to: `/event/${e.id}`,
        })),
      });
    }

    const reps = rankMatches(pieces, q, p => [p.title, p.composer, p.fullTitle]);
    if (reps.length) {
      out.push({
        label: t('nav.repertoire'), Icon: Music,
        items: reps.map(p => ({
          key: `rep-${p.id}`,
          label: p.title,
          sub: [p.composer, pieceEnsembleIds(p).map(id => ensembleDisplayName(ensembleMap[id])).filter(Boolean).join(', ')].filter(Boolean).join('\u00a0· '),
          to: `/piece/${p.id}`,
        })),
      });
    }

    const anns = rankMatches(publishedAnnouncements, q, a => (__ORG_PERSONNEL__ ? [a.title, a.body] : [a.title]));
    if (anns.length) {
      out.push({
        label: t('nav.announcements'), Icon: Megaphone,
        items: anns.map(a => ({
          key: `ann-${a.id}`,
          label: a.title,
          sub: a.ensembleId ? ensembleDisplayName(ensembleMap[a.ensembleId]) : t('search.schoolWide'),
          // A personnel org lands on the post itself (PubAnnouncements' anchor).
          to: __ORG_PERSONNEL__ ? `/announcements#ann-${a.id}` : '/announcements',
        })),
      });
    }

    const enss = rankMatches(ensembles, q, e => [e.name]);
    if (enss.length) {
      out.push({
        label: t('nav.ensembles'), Icon: Users,
        items: enss.map(e => ({
          key: `ens-${e.id}`,
          label: ensembleDisplayName(e),
          sub: e.defaultLocation,
          to: `/ensemble/${e.id}`,
        })),
      });
    }

    // No assignments page in a personnel org, so none are offered there.
    const asgs = __ORG_PERSONNEL__ ? [] : rankMatches(publishedAssignments, q, a => [a.title, a.type]);
    if (asgs.length) {
      out.push({
        label: t('cal.assignments'), Icon: ClipboardCheck,
        items: asgs.map(a => ({
          key: `asg-${a.id}`,
          label: a.title,
          sub: [a.type, `${t('cal.due')} ${formatDate(a.dueDate, { month: 'short', day: 'numeric' })}`].join('\u00a0· '),
          to: '/assignments',
        })),
      });
    }

    return out;
    // `lang` is read through t(), which the linter cannot see: the labels
    // must rebuild when the EN|ES toggle flips.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, events, pieces, publishedAnnouncements, ensembles, publishedAssignments, ensembleMap, lang]);

  const flat = useMemo(() => groups.flatMap(g => g.items), [groups]);

  useEffect(() => { setActive(__ORG_PERSONNEL__ ? 0 : -1); }, [q]);

  // Keep the keyboard-highlighted row visible.
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function select(item: ResultItem) {
    navigate(item.to);
    if (__ORG_PERSONNEL__) revealAnchor(item.to);
    onClose();
  }

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(a => Math.min(a + 1, Math.max(flat.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(a => Math.max(a - 1, __ORG_PERSONNEL__ ? 0 : -1));
    } else if (e.key === 'Enter') {
      const item = flat[active];
      if (item) {
        e.preventDefault();
        select(item);
      } else if (!__ORG_PERSONNEL__ && q) {
        e.preventDefault();
        // No Ask to answer it: Enter opens the first result, as it always did.
        if (askFailed) { if (flat[0]) select(flat[0]); return; }
        ask?.[1](q);
        // Put a phone's keyboard away: the answer is under it.
        if (matchMedia('(pointer: coarse)').matches) e.currentTarget.blur();
      }
    }
  }

  // Hidden delight (#easter-eggs): a few magic words answer back.
  const egg = searchEgg(q, getLang());

  let idx = -1;
  return (
    <div className="pub-search-overlay" role="dialog" aria-modal="true" aria-label={t('nav.search')} onClick={onClose}>
      <div className="pub-search-panel" onClick={e => e.stopPropagation()}>
        <div className="pub-search-inputrow">
          <Search size={17} className="pub-search-glyph" />
          <input
            className="pub-search-input"
            type="search"
            placeholder={__ORG_PERSONNEL__ ? t('search.placeholder') : ASK_PLACEHOLDER[lang]}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onInputKeyDown}
            autoFocus
            autoComplete="off" enterKeyHint="search"
            autoCorrect="off"
            spellCheck={false}
            aria-label={t('nav.search')}
          />
          <button className="pub-search-close" onClick={onClose} aria-label={t('search.close')}>
            <X size={18} />
          </button>
        </div>

        <div className="pub-search-results" ref={listRef}>
          {/* One slot, not two: a personnel build keeps no empty child (#ask). */}
          {__ORG_PERSONNEL__ ? q.length < 2 && <div className="pub-search-hint">{t('search.hintNoAssignments')}</div> : (
            <>
              {AskPanel && ask && (
                <Suspense fallback={q.length >= 2 ? <div className="pub-search-hint" role="status">{ASK_LOOKING[lang]}</div> : null}>
                  <AskPanel
                    query={query} turn={ask[0]} hasMatches={flat.length > 0 || !!egg} onClose={onClose}
                    onAsk={(text, reading) => { setQuery(text); ask[1](text, reading); }}
                  />
                </Suspense>
              )}
              {q.length < 2 && <div className="pub-search-hint">{t('search.hint')}</div>}
            </>
          )}
          {__ORG_PERSONNEL__ && q.length >= 2 && flat.length === 0 && !egg && (
            <div className="pub-search-empty">{t('search.noMatches', { q })}</div>
          )}
          {egg && <div className="pub-search-egg">{egg}</div>}
          {groups.map(g => (
            <div key={g.label} className="pub-search-group">
              <div className="pub-search-group-label">
                <g.Icon size={13} /> {g.label}
              </div>
              {g.items.map(item => {
                idx += 1;
                const isActive = idx === active;
                return (
                  <button
                    key={item.key}
                    type="button"
                    data-active={isActive || undefined}
                    className={`pub-search-item ${isActive ? 'active' : ''}`}
                    onClick={() => select(item)}
                  >
                    <span className="pub-search-item-label">{item.label}</span>
                    {item.sub && <span className="pub-search-item-sub">{item.sub}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
