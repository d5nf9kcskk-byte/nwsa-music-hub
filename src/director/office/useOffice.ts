import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDoc, collection, deleteDoc, doc, getDoc, limit, limitToLast, onSnapshot, orderBy, query, setDoc, updateDoc, type QuerySnapshot,
} from 'firebase/firestore';
import { db } from '../firebase';
import { auth } from '../firebaseAuth';
import { FIXTURES_ON } from '../hooks/fixtures';
import {
  FIXTURE_BROADCASTS, FIXTURE_BROADCAST_TO, FIXTURE_SECTION_LINKS, FIXTURE_THREADS, FIXTURE_THREAD_MESSAGES,
} from '../hooks/fixturesAdult';
import { noteLoadOk } from '../../shared/appStatus';
import { watchCollection } from '../../shared/watchCollection';
import { usePersonnelGate } from '../hooks/personnelGate';
import { currentDirectorName } from '../currentDirector';
import { reportWriteError, trackWrite, whenQueued } from '../writeStatus';
import { formatDate, formatTime } from '../utils';
import { ORG } from '../../org';
import { orgClock } from '../../shared/memberView';
import {
  mailCapDay, mailLeft, readStamp, sectionSlug, settleSend, type Audience, type Broadcast, type BroadcastTo, type SendResult, type ThreadMessage, type ThreadSummary,
} from './officeCore';

/**
 * Data for messages to players (#messages). Staff hooks subscribe only for an
 * Owner/Director in a personnel org (the same gate as the pay tier: a denied
 * listener is fatal), and a player's hooks only ever name THEIR OWN thread.
 * With no database (VITE_FIXTURES) every hook serves the fixtures and keeps
 * writes in memory, so the screens can be seen and used with nothing online.
 */
const fixtures = !db && FIXTURES_ON;

/** "Dec 11, 3:42 PM": in English and the org's own time zone, whatever the device says. */
export function fmtAt(at: number): string {
  const { today, now } = orgClock(ORG.timezone, new Date(at));
  return `${formatDate(today, { month: 'short', day: 'numeric' })}, ${formatTime(now)}`;
}

/** A send button's answer (officeCore settleSend): 'queued' as soon as the
 *  write waits on this device, so the button never sits on "Sending…";
 *  'refused' when the rules said no. A queued write refused later goes to the
 *  staff tray and to `onLate`, which the screen shows (the player page has no tray). */
export function sendOutcome(write: Promise<unknown>, label: string, onLate?: (r: 'refused' | 'failed') => void): Promise<SendResult> {
  return settleSend(write, whenQueued, r => { reportWriteError(`${label} did not send`); onLate?.(r); });
}

/** Fixture-only state shared by every screen that shows it (the nav badge and the
 *  inbox are different hook instances), so a write in the preview shows everywhere. */
function fxStore<T>(initial: T): () => [T, (f: (v: T) => T) => void] {
  let value = initial;
  const subs = new Set<(v: T) => void>();
  const update = (f: (v: T) => T) => { value = f(value); subs.forEach(fn => fn(value)); };
  return () => {
    const [v, set] = useState(value);
    useEffect(() => { subs.add(set); return () => { subs.delete(set); }; }, []);
    return [v, update]; // `update` never changes, so it is safe in a dependency list
  };
}
const useFxThreads = fxStore<ThreadSummary[]>(fixtures ? (FIXTURE_THREADS as ThreadSummary[]) : []);
const useFxBroadcasts = fxStore<Broadcast[]>(fixtures ? (FIXTURE_BROADCASTS as Broadcast[]) : []);

/** What an empty list means: nothing there, not read yet, or it did not load (#sent-shows).
 *  Never say "nothing sent" from the last two. */
export type Load = 'loading' | 'ok' | 'failed';
/** An empty list with no signal is only this device's empty memory, not the Hub's answer. */
const answered = (snap: QuerySnapshot): Load => (!snap.empty || !snap.metadata.fromCache ? 'ok' : 'loading');

/** The office inbox: every thread, newest first. */
export function useThreads(enabled = true) {
  const gate = usePersonnelGate();
  const [live, setLive] = useState<ThreadSummary[]>([]);
  const [load, setLoad] = useState<Load>(fixtures ? 'ok' : 'loading');
  const [fx, setFx] = useFxThreads();
  useEffect(() => {
    if (!db || !enabled || gate !== 'open') return;
    return watchCollection(query(collection(db, 'threads')), 'threads',
      snap => { setLoad(answered(snap)); setLive(snap.docs.map(d => ({ personnelId: d.id, ...d.data() } as ThreadSummary))); }, undefined, () => setLoad('failed'));
  }, [enabled, gate]);
  const threads = useMemo(() => [...(fixtures ? fx : live)].sort((a, b) => b.lastAt - a.lastAt), [fx, live]);
  const markRead = useCallback((t: ThreadSummary) => {
    if (fixtures) { setFx(list => list.map(x => x.personnelId === t.personnelId ? { ...x, staffReadAt: readStamp(t) } : x)); return; }
    if (db) void updateDoc(doc(db, 'threads', t.personnelId), { staffReadAt: readStamp(t) }).catch(() => {});
  }, [setFx]);
  return { threads, markRead, load };
}

/** One thread's messages, oldest first, and a way to add one. `side` is who is typing. */
export function useThread(personnelId: string, side: 'staff' | 'member', enabled = true) {
  const gate = usePersonnelGate();
  const [live, setLive] = useState<ThreadMessage[] | null>(null); // null until the first answer
  const [fx, setFx] = useState<ThreadMessage[]>(fixtures ? (FIXTURE_THREAD_MESSAGES[personnelId] ?? []) : []);
  const [failed, setFailed] = useState(false);
  const ok = enabled && !!personnelId && (side === 'member' || gate === 'open');
  useEffect(() => {
    if (!db || !ok) return;
    // The newest 300, oldest first; metadata changes so a message still on this device shows as not sent.
    return onSnapshot(query(collection(db, 'threads', personnelId, 'messages'), orderBy('at'), limitToLast(300)), { includeMetadataChanges: true },
      snap => { setFailed(false); setLive(snap.docs.map(d => ({ id: d.id, ...d.data(), pending: d.metadata.hasPendingWrites } as ThreadMessage))); }, () => { setFailed(true); setLive([]); });
  }, [ok, personnelId]);
  /** `email`: the writer ticked the box, so the other side is emailed that there
   *  is a message (#email-opt-in). The function emails nobody without it. */
  async function send(text: string, onLate?: (r: 'refused' | 'failed') => void, email = false): Promise<SendResult> {
    const body = text.trim();
    if (!body) return 'failed';
    const at = Date.now();
    if (fixtures) { setFx(m => [...m, { id: `fx-${at}`, from: side, text: body, at, ...(side === 'staff' ? { byName: 'You' } : {}) }]); return 'sent'; }
    if (!db || !auth?.currentUser?.email) return 'failed';
    const me = auth.currentUser.email;
    return sendOutcome(addDoc(collection(db, 'threads', personnelId, 'messages'),
      { ...(side === 'staff' ? { from: 'staff', text: body, at, byEmail: me, byName: (currentDirectorName() ?? 'The office').slice(0, 120) } : { from: 'member', text: body, at }), ...(email ? { email: true } : {}) }),
    'Message', onLate);
  }
  return { messages: fixtures ? fx : live ?? [], send, failed, loading: !!db && enabled && !!personnelId && (side === 'member' || gate !== 'blocked') && !live };
}

/** A player's own thread summary, for the unread mark. */
export function useMyThread(personnelId: string) {
  const [live, setLive] = useState<ThreadSummary | null>(null);
  const [fx, setFx] = useState<ThreadSummary | null>(fixtures ? ((FIXTURE_THREADS as ThreadSummary[]).find(t => t.personnelId === personnelId) ?? null) : null);
  useEffect(() => {
    if (!db || !personnelId) return;
    return onSnapshot(doc(db, 'threads', personnelId), snap => setLive(snap.exists() ? ({ personnelId, ...snap.data() } as ThreadSummary) : null), () => setLive(null));
  }, [personnelId]);
  const thread = fixtures ? fx : live;
  const markRead = useCallback((t: ThreadSummary) => {
    if (fixtures) { setFx({ ...t, memberReadAt: readStamp(t) }); return; }
    if (db) void updateDoc(doc(db, 'threads', t.personnelId), { memberReadAt: readStamp(t) }).catch(() => {});
  }, []);
  return { thread, markRead };
}

/** The Sent list, newest first. A press writes a request; the function does the rest. */
export function useBroadcasts() {
  const gate = usePersonnelGate();
  const [live, setLive] = useState<Broadcast[]>([]);
  const [load, setLoad] = useState<Load>(fixtures ? 'ok' : 'loading');
  const [fx, setFx] = useFxBroadcasts();
  useEffect(() => {
    if (!db || gate !== 'open') return;
    const stop = watchCollection(query(collection(db, 'memberMailQueue'), orderBy('queuedAt', 'desc'), limit(30)), 'memberMailQueue',
      snap => { setLoad(answered(snap)); setLive(snap.docs.map(d => ({ id: d.id, ...d.data() } as Broadcast))); }, undefined, () => setLoad('failed'));
    return () => { stop(); noteLoadOk('memberMailQueue'); }; // the strip must not follow a person off the screen
  }, [gate]);
  /** `sendAt` (#send-later): send at that time, not now. The function's minute sweep sends it.
   *  `id`: the request's own id, for one that must be found again (a scheduled post's email). */
  async function send(req: { audience: Audience; section?: string; personnelId?: string; eventId?: string; subject: string; body: string; email: boolean; postId?: string; sendAt?: number }, reach: { send: number; noAddress: number; shared?: number }, id?: string): Promise<boolean> {
    const queuedAt = Date.now();
    if (fixtures) {
      setFx(b => [{
        id: id ?? `fx-b${queuedAt}`, byEmail: 'you@example.org', ...req, queuedAt,
        ...(req.sendAt ? {} : { status: 'queued' as const, counts: req.email ? { send: reach.send, noAddress: reach.noAddress, shared: reach.shared ?? 0 } : { hub: reach.send + reach.noAddress + (reach.shared ?? 0), send: 0, noAddress: 0 } }),
      }, ...b]);
      return true;
    }
    if (!db || !auth?.currentUser?.email) return false;
    const dbRef = db;
    const email = auth.currentUser.email;
    // Only the keys the rules allow: no section on an "everyone" request, and so on.
    const request = {
      byEmail: email, subject: req.subject.trim(), body: req.body, audience: req.audience, queuedAt,
      email: req.email, // always written: a request without it is an old copy's, which the function refuses
      ...(req.postId ? { postId: req.postId } : {}),
      ...(req.audience === 'section' ? { section: req.section } : {}),
      ...(req.audience === 'person' ? { personnelId: req.personnelId } : {}),
      ...(req.audience === 'call' ? { eventId: req.eventId } : {}),
      ...(req.sendAt ? { sendAt: req.sendAt } : {}),
    };
    const write = id ? () => setDoc(doc(dbRef, 'memberMailQueue', id), request) : () => addDoc(collection(dbRef, 'memberMailQueue'), request);
    return !!(await trackWrite('Broadcast', () => write().then(() => true)));
  }
  /** A message set to send later that has not gone yet (no status). */
  async function waiting(id: string): Promise<boolean | null> {
    if (fixtures) return fx.some(x => x.id === id && !x.status);
    if (!db) return false;
    try { const s = await getDoc(doc(db, 'memberMailQueue', id)); return s.exists() && s.get('status') === undefined; } catch { return null; }
  }
  /** Cancel a message waiting to send later: deletes the request. The rules
   *  refuse once the sweep has claimed it, so it is cancelled or sent, never both. */
  async function cancel(id: string): Promise<boolean> {
    if (fixtures) { setFx(b => b.filter(x => x.id !== id)); return true; }
    if (!db) return false;
    try { await deleteDoc(doc(db, 'memberMailQueue', id)); return true; } catch { return false; }
  }
  return { broadcasts: fixtures ? fx : live, load, send, cancel, waiting };
}

const DAY_MS = 86_400_000;
/** Emails Write may still send today: the day's ONE count, read live (owner or
 *  director, Admin on AISO; firestore.aiso.rules). null until it answers, or if it cannot. */
export function useMailLeft(): number | null {
  const gate = usePersonnelGate();
  const [day, setDay] = useState(() => mailCapDay(Date.now()));
  const [got, setGot] = useState<{ day: string; left: number } | null>(null);
  useEffect(() => {
    // The count starts again at UTC midnight (7 PM in Atlanta), the server's day
    // key: read the new day's then, and when the tab comes back (a frozen iPad
    // tab's timer proves nothing).
    const toToday = () => setDay(mailCapDay(Date.now()));
    const t = window.setTimeout(toToday, DAY_MS - (Date.now() % DAY_MS) + 1000);
    document.addEventListener('visibilitychange', toToday);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', toToday); };
  }, [day]);
  useEffect(() => {
    if (!db || gate !== 'open') return;
    return onSnapshot(doc(db, 'memberMailCaps', day), snap => setGot({ day, left: mailLeft(snap.get('count')) }), () => setGot(null));
  }, [gate, day]);
  // Only this day's answer counts: yesterday's count never gates today's send.
  const left = gate === 'open' && got?.day === day ? got.left : null;
  return fixtures ? mailLeft(12) : left;
}

/** Who one broadcast reached, player by player. Subscribes only while a row is open. */
export function useBroadcastTo(id: string | null): BroadcastTo[] {
  const [live, setLive] = useState<BroadcastTo[]>([]);
  useEffect(() => {
    if (!db || !id) return;
    return onSnapshot(collection(db, 'memberMailQueue', id, 'to'),
      snap => setLive(snap.docs.map(d => ({ personnelId: d.id, ...d.data() } as BroadcastTo))), () => setLive([]));
  }, [id]);
  if (fixtures) return id ? ((FIXTURE_BROADCAST_TO[id] ?? []) as BroadcastTo[]) : [];
  return id ? live : [];
}

/** One chat link per section. Staff write; players read (and see their own section's). */
export function useSectionLinks(canWrite: boolean) {
  const [live, setLive] = useState<Record<string, string> | null>(null);
  const [fx, setFx] = useState<Record<string, string>>(fixtures ? Object.fromEntries(FIXTURE_SECTION_LINKS.map(l => [l.section, l.url])) : {});
  useEffect(() => {
    if (!db) return;
    return onSnapshot(collection(db, 'sectionLinks'),
      snap => setLive(Object.fromEntries(snap.docs.map(d => [String(d.get('section')), String(d.get('url'))]))), () => setLive({}));
  }, []);
  const links = fixtures ? fx : live ?? {};
  async function save(section: string, url: string) {
    if (!canWrite) return;
    if (fixtures) { setFx(l => ({ ...l, [section]: url })); return; }
    if (!db) return;
    const dbRef = db;
    await trackWrite('Chat link', () => setDoc(doc(dbRef, 'sectionLinks', sectionSlug(section)), { section, url, updatedAt: Date.now(), updatedBy: currentDirectorName() }));
  }
  async function clear(section: string) {
    if (!canWrite) return;
    if (fixtures) { setFx(l => { const n = { ...l }; delete n[section]; return n; }); return; }
    if (!db) return;
    const dbRef = db;
    await trackWrite('Chat link removed', () => deleteDoc(doc(dbRef, 'sectionLinks', sectionSlug(section))));
  }
  return { links, save, clear, loading: !!db && !live };
}
