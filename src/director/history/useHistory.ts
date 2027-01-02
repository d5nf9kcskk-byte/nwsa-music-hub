import { useEffect, useState } from 'react';
import { collection, FieldPath, limit, onSnapshot, orderBy, query, Timestamp, where } from 'firebase/firestore';
import { db } from '../firebase';
import { zonedEpoch } from '../../shared/concertCheckin';
import { HISTORY, tag, tagsOf, withoutRenewals, type HistoryBy, type HistoryKind, type HistoryRow } from '../../shared/history';
import { FIXTURES_ON } from '../hooks/fixtures';
import { FIXTURE_HISTORY } from '../hooks/fixtureHistory';
import { ORG } from '../../org';

export interface HistoryFilter {
  doc?: string; player?: string; kind?: HistoryKind;
  /** An address, or who a row is by when no person did it. */
  person?: string; by?: HistoryBy;
  /** YYYY-MM-DD, the orchestra's own days, both included. */
  from?: string; to?: string;
  /** Screens and cards opened too. */
  opened?: boolean;
}
export type Shown = HistoryRow & { id: string; at: number };

const PAGE = 100, MOST = 2000;
/** How many a page shows before it looks further back by itself. */
const ENOUGH = 25;

const nextDay = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * The history that fits a filter, newest first. Firestore finds rows by ONE
 * tag's own time (`tagged`, no index to deploy); what is left of the filter is applied here,
 * and it reads further back until there is enough to show.
 */
export function useHistory(f: HistoryFilter) {
  const tags = [
    f.doc && tag.doc(f.doc), f.player && tag.player(f.player), f.person && tag.person(f.person), f.by && tag.by(f.by),
    f.kind ? tag.kind(f.kind) : !f.opened && tag.done,
  ].filter(Boolean) as string[];
  const key = JSON.stringify([tags, f.from, f.to]);
  const [more, setMore] = useState({ key, n: PAGE });
  const n = more.key === key ? more.n : PAGE;
  const [got, setGot] = useState<{ key: string; n: number; rows: Shown[]; read: number } | null>(null);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    const [all, from, to] = JSON.parse(key) as [string[], string?, string?];
    const start = from ? zonedEpoch(from, '00:00', ORG.timezone) : 0;
    const end = to ? zonedEpoch(nextDay(to), '00:00', ORG.timezone) : Infinity;
    const fits = (r: Shown) => { const own = tagsOf(r); return all.every(t => own.includes(t)); };
    if (!db) {
      if (FIXTURES_ON) void Promise.resolve().then(() => setGot({ key, n, rows: withoutRenewals(FIXTURE_HISTORY.filter(r => fits(r) && r.at >= start && r.at < end)), read: 0 }));
      return;
    }
    const by = all.length ? new FieldPath('t', all[0]) : new FieldPath('at');
    return onSnapshot(query(
      collection(db, HISTORY),
      ...(from ? [where(by, '>=', Timestamp.fromMillis(start))] : []),
      ...(to ? [where(by, '<', Timestamp.fromMillis(end))] : []),
      orderBy(by, 'desc'), limit(n),
    ), snap => {
      setFailed('');
      const rows = withoutRenewals(snap.docs.map(d => ({ ...d.data(), id: d.id, at: (d.get('at') as Timestamp).toMillis() }) as Shown).filter(fits));
      setGot({ key, n, rows, read: snap.size });
      if (rows.length < Math.min(ENOUGH, n) && snap.size === n && n < MOST) setMore({ key, n: Math.min(MOST, n * 2) });
    }, e => { console.error('history: could not be read', e.code); setFailed(key); });
  }, [key, n]);

  const ready = got?.key === key;
  return {
    rows: ready ? got.rows : [],
    state: failed === key ? 'error' as const : ready ? 'ready' as const : 'loading' as const,
    older: ready && got.read >= got.n && got.n < MOST ? () => setMore({ key, n: Math.min(MOST, n + PAGE) }) : null,
    /** The most it will read for one filter was read: there may be more, further back. */
    full: ready && got.read >= MOST,
  };
}
