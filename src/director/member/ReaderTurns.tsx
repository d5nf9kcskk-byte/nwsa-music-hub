import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { currentDirectorEmail, currentDirectorName } from '../currentDirector';
import { markKey, type PartSpan } from './markings';
import { putDoc, watch } from './markStore';
import { leadDoc, leadPage, leads, leadsPath, libraryFileOf, ownLeadAt, type Lead } from './turns';

/**
 * Synced page turns (#reader-longtail, docs/reader-longtail.md): lead the
 * turns of what is open, or follow someone who leads on the same file. Part
 * of the reader's tools, so it loads only once Tools has been opened, and
 * it listens to nothing until this box has been.
 *
 * It stays mounted with its box shut and in concert mode, where a follower
 * keeps following and a leader keeps leading with nothing new on screen.
 * Leading writes one small doc a turn and deletes it at Stop or when the
 * part closes; following writes nothing.
 */
export type TurnSync = { mode: 'lead' } | { mode: 'follow'; leader: string; name: string } | null;
export interface TurnsWith {
  /** Whose marks these are: the id a lead is kept under. */
  owner: string;
  parts: readonly PartSpan[];
  /** The file in view and its own page; none on a page with no file (TACET). */
  path?: string;
  page?: number;
  sync: TurnSync;
  setSync: (s: TurnSync) => void;
  /** Turn to a page of what is open. */
  goTo: (page: number) => void;
  /** False while the reader is read-only: following only, since leading is a write. */
  canLead: boolean;
}

const NOT_SHARED = 'Your turns could not be shared. Check the internet on this device, and that its clock is right.';
type Docs = ReadonlyMap<string, ReadonlyMap<string, unknown>>;

/** The caller's name exactly as the Hub has it: the rules take a lead under no other. */
async function hubName(): Promise<string> {
  const email = currentDirectorEmail();
  if (!db || !email) return currentDirectorName() ?? '';
  const n: unknown = (await getDoc(doc(db, 'directors', email))).get('name');
  return typeof n === 'string' ? n : '';
}

/** Watch who leads on one open file, by leader id. A file of one's own library has one lead at most: one's own, from another device. */
function watchLeads(path: string, key: string, owner: string, onChange: (byLeader: ReadonlyMap<string, unknown>) => void): () => void {
  const none = () => onChange(new Map());
  const file = libraryFileOf(path, owner);
  if (!file) return watch<unknown>(leadsPath(key), onChange, none);
  return watch<unknown>(`library/${owner}/turns`, docs => onChange(docs.has(file) ? new Map([[owner, docs.get(file)]]) : new Map()), none);
}

export default function ReaderTurns({ shown, w }: { shown: boolean; w: TurnsWith }) {
  const { owner, parts, path, page, sync, setSync, goTo, canLead } = w;
  const [docs, setDocs] = useState<{ by: Docs; at: number }>({ by: new Map(), at: 0 });
  const [said, setSaid] = useState('');
  const files = [...new Set(parts.map(p => p.path))].join('\n');
  // Nothing is listened to until this box has been opened once.
  const [used, setUsed] = useState(shown);
  if (shown && !used) setUsed(true);

  // Word from the Hub on one file's leads. A followed leader who is no longer among them has stopped.
  const seen = useRef(new Map<string, ReadonlyMap<string, unknown>>());
  const heard = useEffectEvent((file: string, by: ReadonlyMap<string, unknown>) => {
    const at = Date.now();
    seen.current.set(file, by);
    setDocs({ by: new Map(seen.current), at });
    if (sync?.mode === 'follow' && !leads(seen.current, at).some(l => l.leader === sync.leader)) { setSync(null); setSaid(`${sync.name} stopped leading.`); }
  });
  useEffect(() => {
    if (!used) return;
    const all = seen.current;
    let dead = false;
    const offs: (() => void)[] = [];
    for (const file of files ? files.split('\n') : []) {
      void markKey(file).then(key => {
        if (!dead) offs.push(watchLeads(file, key, owner, by => heard(file, by)));
      });
    }
    return () => { dead = true; offs.forEach(off => off()); all.clear(); };
  }, [used, files, owner]);

  const leading = sync?.mode === 'lead';
  // ponytail: a lead is fresh as of the last word from the Hub, not by a clock of its own; a timer if a stale name ever lingers.
  const list = leads(docs.by, docs.at).filter(l => !(leading && l.leader === owner));
  const followed = sync?.mode === 'follow' ? list.find(l => l.leader === sync.leader) : undefined;

  // ── Following: each new turn of the leader's is made here. A turn by hand is left alone until their next. ──
  const applied = useRef('');
  const follow = useEffectEvent((l: Lead) => { const to = leadPage(parts, l); if (to) goTo(to); });
  const mark = followed ? `${followed.path}|${followed.page}|${followed.at}` : '';
  useEffect(() => {
    if (mark === applied.current) return;
    applied.current = mark;
    if (followed) follow(followed);
  }, [mark, followed]);

  // ── Leading: the page in view, written at each turn; every doc written is deleted at Stop or close. ──
  const wrote = useRef(new Map<string, readonly [string, string]>());
  const live = useRef(false);
  const name = useRef<Promise<string> | null>(null);
  const refused = useEffectEvent(() => { if (live.current) { setSync(null); setSaid(NOT_SHARED); } });
  const lead = useEffectEvent((file: string, n: number) => {
    const at = Date.now();
    name.current ??= hubName();
    void Promise.all([markKey(file), name.current]).then(([key, who]) => {
      if (!live.current) return;
      const where = ownLeadAt(file, key, owner);
      // In a concert book the lead moves with the leader: the one left on the last file is taken away.
      for (const [k, [col, id]] of wrote.current) if (k !== where.join('/')) { wrote.current.delete(k); void putDoc(col, id, null).catch(() => {}); }
      wrote.current.set(where.join('/'), where);
      return putDoc(where[0], where[1], leadDoc(n, at, who));
    }).catch(refused);
  });
  useEffect(() => {
    if (!leading) return;
    live.current = true;
    const mine = wrote.current;
    return () => {
      live.current = false;
      for (const [col, id] of mine.values()) void putDoc(col, id, null).catch(() => {});
      mine.clear();
    };
  }, [leading]);
  useEffect(() => { if (leading && path && page) lead(path, page); }, [leading, path, page]);

  if (!shown) return null;
  // An office account may rename itself, so its lead says it is the office's: a player's name alone is always that player.
  const label = (l: Lead) => (l.leader === owner ? 'your other device' : l.leader.startsWith('staff:') ? `${l.name || 'the office'} (office)` : l.name || 'another player');
  return (
    <div className="dir-reader-tool">
      {leading && <>
        <p><b>You are leading the turns.</b> Anyone who has this part and chooses to follow turns when you turn. They see your name and the page you are on.</p>
        <div className="dir-reader-tool-row"><button type="button" className="dir-reader-tool-go" onClick={() => setSync(null)}>Stop leading</button></div>
      </>}
      {sync?.mode === 'follow' && <>
        <p><b>Following {sync.name}.</b> Your page turns when theirs does. You can still turn by hand; their next turn brings you back.</p>
        <div className="dir-reader-tool-row"><button type="button" className="dir-reader-tool-go" onClick={() => setSync(null)}>Stop following</button></div>
      </>}
      {!sync && <>
        {list.length === 0 && <p>Nobody is leading the turns on this part now.</p>}
        {list.map(l => (
          <div key={l.leader} className="dir-reader-tool-row">
            <button type="button" className="dir-reader-tool-go" onClick={() => { setSaid(''); setSync({ mode: 'follow', leader: l.leader, name: label(l) }); }}>Follow {label(l)}</button>
          </div>
        ))}
        {canLead && path && <div className="dir-reader-tool-row">
          <button type="button" className="dir-reader-tool-go" onClick={() => { setSaid(''); setSync({ mode: 'lead' }); }}>Lead the turns</button>
        </div>}
        <p>For stand partners on one part, or your own second device. Both devices need the internet: with none in the hall, nothing is shared.</p>
      </>}
      {said && <p role="status">{said}</p>}
    </div>
  );
}
