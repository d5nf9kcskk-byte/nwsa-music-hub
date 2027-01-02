import { useMemo, useState } from 'react';
import { Pick } from '../../shared/Pick';
import { byLastName, displayName, lastFirst } from '../../shared/personName';
import { KINDS, sentence, type HistoryBy, type HistoryKind } from '../../shared/history';
import { useCurrentDirector } from '../currentDirector';
import { hasDirectorRole, useDirectors } from '../hooks/useDirectors';
import { usePersonnel } from '../hooks/usePersonnel';
import { Fold } from '../quiet/Fold';
import { formatDate } from '../utils';
import { HistoryList } from './HistoryList';
import { useHistory } from './useHistory';

/** Everything done in the Hub (#history): who, when, and what it said before. The Owner's alone, by the rules too. */
export default function HistoryView() {
  return hasDirectorRole(useCurrentDirector(), 'owner') ? <Everything /> : <p className="dir-page-body">Only the Hub's owner can see this.</p>;
}

const DAY = { month: 'short', day: 'numeric', year: 'numeric' } as const;
const OTHERS: [HistoryBy, string][] = [['hub', 'The Hub, by itself'], ['sheet', 'The Google Sheet'], ['cleanup', 'The after-concert cleanup'], ['unknown', 'No name came with it']];

function Everything() {
  const { directors } = useDirectors();
  const { personnel } = usePersonnel();
  const [who, setWho] = useState('');
  const [player, setPlayer] = useState('');
  const [kind, setKind] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [only, setOnly] = useState<{ doc: string; words: string } | null>(null);
  const [known, setKnown] = useState<Record<string, string>>({});
  const by = OTHERS.find(([k]) => `by:${k}` === who)?.[0];
  const { rows, state, older, full } = useHistory({
    doc: only?.doc, player: player || undefined, person: who && !by ? who : undefined, by,
    kind: kind && kind !== 'all' ? kind as HistoryKind : undefined, opened: kind === 'all', from: from || undefined, to: to || undefined,
  });

  // Everybody listed now, and everybody a row on screen names: somebody since removed can still be looked up.
  const fresh = rows.filter(r => r.email && !(r.email in known));
  if (fresh.length) setKnown({ ...known, ...Object.fromEntries(fresh.map(r => [r.email!, r.name || r.email!])) });
  const people = useMemo(() => Object.entries({ ...known, ...Object.fromEntries(directors.map(d => [d.email, d.name?.trim() || d.email])) })
    .sort((a, b) => a[1].localeCompare(b[1])), [known, directors]);
  const players = useMemo(() => [...personnel].sort((a, b) => byLastName(a.name, b.name)), [personnel]);
  const filtered = !!(who || player || kind || from || to || only);
  // The fold's closed line: what is chosen inside it.
  const said = [
    OTHERS.find(([k]) => k === by)?.[1] ?? (who ? displayName(people.find(([email]) => email === who)?.[1] ?? who) : 'Anybody'),
    player ? displayName(players.find(p => p.id === player)?.name ?? 'one player') : 'any player',
    kind === 'all' ? 'every change and every screen opened' : kind ? KINDS[kind as HistoryKind] : 'every change',
    from && `from ${formatDate(from, DAY)}`, to && `to ${formatDate(to, DAY)}`,
  ].filter(Boolean).join(', ');

  return (
    <div className="dir-tab-page"><div className="dir-page-body hist">
      <Fold title="Filter" says={said}><div className="hist-filters">
        <label><span>Who did it</span><Pick value={who} onChange={e => setWho(e.target.value)}>
          <option value="">Anybody</option>
          {people.map(([email, name]) => <option key={email} value={email}>{displayName(name)}</option>)}
          {OTHERS.map(([k, w]) => <option key={k} value={`by:${k}`}>{w}</option>)}
        </Pick></label>
        <label><span>About which player</span><Pick value={player} onChange={e => setPlayer(e.target.value)}>
          <option value="">Any player</option>
          {players.map(p => <option key={p.id} value={p.id}>{lastFirst(p.name)}</option>)}
        </Pick></label>
        <label><span>What</span><Pick value={kind} onChange={e => setKind(e.target.value)}>
          <option value="">Every change</option>
          <option value="all">Every change, and every screen opened</option>
          {Object.entries(KINDS).map(([k, w]) => <option key={k} value={k}>{w}</option>)}
        </Pick></label>
        <label><span>From</span><input type="date" className="dir-input" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} /></label>
        <label><span>To</span><input type="date" className="dir-input" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></label>
      </div></Fold>
      {only && <p className="hist-note">Only the record in “{only.words}”.</p>}
      {filtered && <button type="button" className="dir-tool-btn" onClick={() => { setWho(''); setPlayer(''); setKind(''); setFrom(''); setTo(''); setOnly(null); }}>Show everything again</button>}
      {state === 'error' ? <p className="hist-note" role="alert">The history did not load. Check your connection and open this screen again.</p>
        : state === 'loading' ? <p className="hist-note" role="status">Loading…</p>
          : rows.length === 0 ? <p className="hist-note">{filtered ? 'Nothing fits this.' : 'Nothing yet.'} The history begins on the day it was added to the Hub.</p>
            : <HistoryList rows={rows} onOnly={r => { setOnly({ doc: r.doc, words: sentence(r) }); window.document.querySelector('.dir-content')?.scrollTo({ top: 0 }); }} />}
      {older && <button type="button" className="dir-tool-btn" onClick={older}>Show older</button>}
      {full && <p className="hist-note">There may be more, further back. Choose a date to see it.</p>}
    </div></div>
  );
}
