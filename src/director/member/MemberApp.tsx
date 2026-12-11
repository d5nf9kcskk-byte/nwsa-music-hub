import '../director.css';
import '../uiUpdates.css';
import '../dirShell.css';
import '../personnel/personnel.css';
import './member.css';
import '../signups/signups.css'; // the printed contract's sheet and its off-screen host
import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { LogOut, CalendarClock, Music, FileMusic, ListMusic, ClipboardSignature, ClipboardList, Wallet, FileDown, MapPin, MessageCircle, Inbox, Phone, Printer, Check } from 'lucide-react';
import { ref as storageRef, getBlob } from 'firebase/storage';
import { auth, storage } from '../firebaseAuth';
import { useEvents } from '../hooks/useEvents';
import { useRepertoire } from '../hooks/useRepertoire';
import { useSignupForms } from '../hooks/useSignups';
import { useMinuteTick } from '../hooks/useAnnouncements';
import { formPath } from '../../shared/formLink';
import { FIXTURES_ON } from '../hooks/fixtures';
import {
  FIXTURE_CONCERT_PERSONNEL, FIXTURE_CONTRACTS, FIXTURE_MEMBER_PERSONNEL_ID, FIXTURE_PAYMENTS, FIXTURE_PERSONNEL, FIXTURE_PERSONNEL_CONTACTS,
} from '../hooks/fixturesAdult';
import { memberView, pieceParts, callsUntil, orgClock, type MemberView } from '../../shared/memberView';
import { getPart, isUpdated, partFileName, listParts, putPart, type StoredPart } from './partStore';
import { calledIds, seatLabel } from '../personnel/personnelOrder';
import { concertPieces, partBookEntries, type BookEntry } from '../personnel/concertRoster';
import { contractTotalCents, formatCents } from '../personnel/contractMoney';
import { resolveContractTokens } from '../personnel/contractTerms';
import { ContractPrintSheet } from '../personnel/ContractSheet';
import { printViaPopup } from '../../shared/printPopup';
import { termsSeen } from '../../shared/contractAccept';
import { NotesText } from '../../public/components/NotesText';
import { formatDate } from '../utils';
import {
  BOOK_NO_SIGNAL, PART_NO_SIGNAL, PartRefused, PartUnavailable, callPlan, callTimes, canPrintContract, contractWords, isCancelled, isChanged, partAnswerError, playerForms, readyFacts, signOutQuestion, stageTimes, wasLine,
} from './playerPage';
import { PAY_METHOD_LABEL, type CalendarEvent, type Contract, type Payment, type Personnel, type RepertoirePiece } from '../types';
import { ORG } from '../../org';
import { MemberMessages } from '../office/MemberMessages';
import { MemberRequests } from './MemberRequests';
import { InstallCoach } from './InstallCoach';
import { liquidArrive, liquidTap } from './liquidTap';
import { recordActivity } from '../hooks/useActivityLog';
import { useSystemDark } from '../../public/theme';

/**
 * A player's own home (#member-sign-in, personnel orgs only): the next call,
 * my part(s), my contract and whether I have been paid. READ-ONLY.
 *
 * Where each thing comes from, and why:
 *   • my roster row, contracts and payments: the `memberHome` function, a
 *     projection without the personnel manager's notes (src/shared/
 *     memberView.ts). Members have no read on those collections at all.
 *   • the schedule and the program: `events` and `repertoire`, which are
 *     world-readable anyway.
 *   • my parts: the members-only Storage path the Bottega ingest writes. That
 *     path is staff-only (#parts-guard), so a player's part comes as bytes
 *     from the `memberPart` function, which hands over only what
 *     pieceParts gives them over their calls (partAllowed); never a download
 *     URL. This screen lists the same parts, through the same pieceParts,
 *     including a section they double in on
 *     that concert (`view.seats`, #doubling). The staff Musician view
 *     (`preview`) reads Storage directly, as staff may.
 * In a fixture build the same projection runs over the fixture roster, for
 * the second flute (`?role=member`).
 *
 * A part opens in the in-app reader (PartReader) and is kept on this device
 * (partStore: IndexedDB, keyed by account + path, deleted on sign-out), so it
 * opens again with no signal. "Updated" = the kept copy's sha256 is not the
 * card's, and opening it fetches the new one.
 */

const PartReader = lazy(() => import('./PartReader'));

type Reading = { bytes: Uint8Array; title: string; fileName: string; note?: string };

function endpoint(name: 'memberHome' | 'memberPart' | 'memberContractAccept'): string {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  return projectId ? `https://us-central1-${projectId}.cloudfunctions.net/${name}` : '';
}

function fixtureView(): MemberView {
  const id = FIXTURE_MEMBER_PERSONNEL_ID;
  return memberView(id,
    FIXTURE_PERSONNEL.find(p => p.id === id) as unknown as Record<string, unknown> | undefined,
    FIXTURE_PERSONNEL_CONTACTS[id] as unknown as Record<string, unknown> | undefined,
    FIXTURE_CONTRACTS.map(c => ({ id: c.id, data: c as unknown as Record<string, unknown> })),
    FIXTURE_PAYMENTS.map(p => ({ id: p.id, data: p as unknown as Record<string, unknown> })),
    FIXTURE_CONCERT_PERSONNEL.map(c => ({ id: c.id, data: c as unknown as Record<string, unknown> })));
}

function useMemberView(preview?: MemberView) {
  const [view, setView] = useState<MemberView | null>(preview ?? (FIXTURES_ON && !auth ? fixtureView() : null));
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  const reload = useCallback(() => setRound(n => n + 1), []);
  /** A contract they just accepted (#contract-accept), shown at once, at the
   *  time the function stored (this device's clock in a fixture build). */
  const markSigned = useCallback((id: string, stored?: number) => {
    const signedAt = stored ?? Date.now();
    setView(v => v && { ...v, contracts: v.contracts.map(c => (c.id === id ? { ...c, status: 'Signed', signedAt } : c)) });
  }, []);
  useEffect(() => {
    if (preview) return; // Musician view: staff built it from what they already read
    const url = endpoint('memberHome');
    const user = auth?.currentUser;
    if (!url || !user) return;
    let gone = false;
    void (async () => {
      try {
        const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
        const data = await res.json().catch(() => null) as { ok?: boolean; view?: MemberView; message?: string } | null;
        if (gone) return;
        if (res.ok && data?.ok && data.view) { setView(data.view); setError(''); }
        else setError(data?.message ?? 'Your details did not load. Try again in a moment.');
      } catch {
        if (!gone) setError('That did not reach the Hub. Check your internet and try again.');
      }
    })();
    return () => { gone = true; };
  }, [preview, round]);
  return { view, error, reload, markSigned };
}

const firstLast = (name: string) => name.includes(', ') ? name.split(', ').reverse().join(' ') : name;
const dayLabel = (d: string) => formatDate(d, { weekday: 'long', month: 'long', day: 'numeric' });
const shortDay = (d: string) => formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' });

/** "Cancelled" or "Changed" in words (never colour alone), the office's note,
 *  and what a moved call used to be. The tags are the staff Today screen's. */
function CallMarks({ e }: { e: CalendarEvent }) {
  const off = isCancelled(e);
  if (!off && !isChanged(e)) return null;
  const was = off ? '' : wasLine(e);
  // The body face, not the title's: these lines sit inside the hero title too.
  const line: React.CSSProperties = { display: 'block', fontFamily: 'var(--hub2-font-body, inherit)', fontSize: 14, fontWeight: 500, letterSpacing: 0, lineHeight: 1.4, marginTop: 2 };
  return (
    <>
      {' '}<span className={`dir-today-tag ${off ? 'cancelled' : 'changed'}`} style={{ verticalAlign: 'middle' }}>{off ? 'Cancelled' : 'Changed'}</span>
      {e.changeNote?.trim() && <span style={line}>{e.changeNote.trim()}</span>}
      {was && <span style={{ ...line, color: 'var(--dir-text-muted)' }}>{was}</span>}
    </>
  );
}

/**
 * `preview` is the staff Musician view (MusicianView.tsx): the same page over a
 * view staff built themselves. It writes NOTHING: no activity rows, no
 * message read stamps (Messages is left out), no parts kept on this device,
 * and the exit button goes back to the Admin Panel without clearing anything.
 */
export default function MemberApp({ user, signOut, preview }: { user: User; signOut: () => void; preview?: MemberView }) {
  const { view, error, reload, markSigned } = useMemberView(preview);
  useEffect(() => { if (!preview) recordActivity('member.open'); }, [preview]);
  // Typing the password scrolls the whole document up for the keyboard; the
  // page then swaps to this one (100dvh, overflow hidden), which can't scroll
  // the document back, so the header stayed under the Dynamic Island
  // (Grant, 2026-12-08, iPhone simulator).
  useEffect(() => { if (!preview) window.scrollTo(0, 0); }, [preview]);
  // The org's date and clock, as the memberPart guard reads them (orgClock).
  const { today, now: nowAt } = orgClock(ORG.timezone);
  // The memberPart guard reads the same window (callsUntil).
  const until = useMemo(() => callsUntil(today), [today]);
  const { events, loading: eventsLoading } = useEvents({ from: today, to: until });
  const { pieces, loading: piecesLoading } = useRepertoire();
  // Forms a player can fill in (playerForms: "Any player with the link" and
  // still open). Before this, a form reached a player only if someone sent
  // the link.
  const { forms: allForms } = useSignupForms();
  const tick = useMinuteTick();
  const forms = useMemo(() => playerForms(allForms, today, tick), [allForms, today, tick]);
  // "No calls" and "No parts" are answers, so they wait for the calendar and
  // the library as well as memberHome; until then the skeleton shows.
  const callsReady = !!view && !eventsLoading;
  const partsReady = callsReady && !piecesLoading;
  const [opening, setOpening] = useState('');
  const [partError, setPartError] = useState('');
  const [reading, setReading] = useState<Reading | null>(null);
  const uid = preview ? '' : user.uid || (FIXTURES_ON ? 'fixtures' : '');
  const [saved, setSaved] = useState<StoredPart[]>([]);
  const refreshSaved = useCallback(() => { if (uid) listParts(uid).then(setSaved).catch(() => {}); }, [uid]);
  useEffect(refreshSaved, [refreshSaved]);

  const person = (view?.person ?? null) as Partial<Personnel> | null;
  const contracts = useMemo(() => (view?.contracts ?? []) as unknown as Contract[], [view]);
  const payments = useMemo(() => (view?.payments ?? []) as unknown as Payment[], [view]);
  const personnelId = view?.personnelId ?? '';

  // My calls: every coming service my contracts call me to (the roll's own rule,
  // calledIds, given the events so a concert-only contract also calls me to that
  // concert's rehearsals and dress), cancelled ones too, so a cancellation shows
  // instead of vanishing.
  // `calls` below is the live ones only: parts and requests never offer a
  // cancelled service (playerPage.ts).
  const allCalls = useMemo(() => events
    .filter((e: CalendarEvent) => e.date >= today && calledIds(contracts, e, events).has(personnelId))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? '')),
  [events, contracts, personnelId, today]);
  // The clock as of this render (above): a call that ended earlier today drops off.
  const { live: calls, next, ahead, after } = useMemo(() => callPlan(allCalls, today, nowAt), [allCalls, today, nowAt]);
  // Concert-day screen: a call today leads with what a player needs in the hall.
  const tonight = next?.date === today ? next : undefined;

  // My parts: pieces on my coming calls, the ones for my chair, through
  // pieceParts, the memberPart guard's own answer (#parts-guard), concert by
  // concert. A section I double in on a concert (#doubling) adds its parts for
  // that concert's pieces, at its rehearsals too; `also` names that section
  // ('' = my own). A part change on that concert (#part-assignment) overrides
  // both there; `assigned` marks a part that is mine only because of one.
  const partsOn = useCallback((p: RepertoirePiece, on: CalendarEvent[]) => {
    const own = (seat?: { section?: string; instrument?: string }) => !seat || (seat.section === person?.section && seat.instrument === person?.instrument);
    return pieceParts(view, p, on)
      .map(({ part, seat, assigned }) => ({ ...part, assigned: !!assigned, also: own(seat) ? '' : seat?.section ?? '' }))
      .sort((a, b) => (a.also ? 1 : 0) - (b.also ? 1 : 0) || a.also.localeCompare(b.also));
  }, [person, view]);
  const myParts = useMemo(() => pieces
    .map(p => ({ piece: p, parts: partsOn(p, calls) }))
    .filter(x => x.parts.length), [calls, pieces, partsOn]);

  // The section I lead on this concert, if any (#section-principal).
  const leadOn = (eventId: string) => view?.chairs?.some(c => c.eventId === eventId && c.principal)
    ? person?.section || person?.instrument || 'your section'
    : view?.seats?.find(s => s.eventId === eventId && s.principal)?.section;

  const tonightParts = tonight ? myParts.filter(x => tonight.pieceIds?.includes(x.piece.id) || x.piece.eventIds?.includes(tonight.id)) : [];

  // Program (Grant, 2026-12-03): each coming concert's pieces, in order. A
  // tacet placeholder is not repertoire (Grant, 2026-12-06).
  const programs = useMemo(() => calls.filter(e => e.type === 'Concert')
    .map(c => ({ concert: c, list: concertPieces(pieces, c).filter(p => !p.tacet) }))
    .filter(x => x.list.length), [calls, pieces]);

  // Part books (#part-books): per coming concert, my parts in program order, one
  // PDF, with a TACET page where a piece the orchestra does not play falls.
  // That concert's parts only: a part change there governs its book.
  const books = useMemo(() => calls.filter(e => e.type === 'Concert')
    .map(c => {
      const program = concertPieces(pieces, c);
      return { concert: c, parts: partBookEntries(program, new Map(program.map(p => [p.id, partsOn(p, [c])]))) };
    })
    .filter(b => b.parts.length), [calls, pieces, partsOn]);

  async function openBook(c: CalendarEvent, parts: BookEntry<{ path: string; label: string; sha256?: string }>[]) {
    setPartError('');
    setOpening(`book:${c.id}`);
    const title = `${c.title || 'Concert'}: part book`;
    if (!preview) recordActivity('part.open', title);
    try {
      const [{ PDFDocument }, { addTacetPage }] = await Promise.all([import('pdf-lib'), import('./tacetPage')]);
      const book = await PDFDocument.create();
      for (const entry of parts) {
        if ('tacet' in entry) { await addTacetPage(book, entry.pieceTitle, entry.composer); continue; }
        const { part, pieceTitle } = entry;
        const kept = uid ? await getPart(uid, part.path).catch(() => undefined) : undefined;
        let bytes = kept && !isUpdated(kept, part.sha256) ? kept.bytes : undefined;
        if (!bytes) {
          try {
            bytes = await download(part.path, part.label, pieceTitle);
            if (uid) await putPart(uid, { path: part.path, label: part.label, pieceTitle, bytes }).catch(() => {});
          } catch (err) {
            if (err instanceof PartRefused) throw new PartRefused(`${pieceTitle}, ${part.label}: ${err.message}`);
            bytes = kept?.bytes;
            if (!bytes) throw err;
          }
        }
        const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
        (await book.copyPages(src, src.getPageIndices())).forEach(pg => book.addPage(pg));
      }
      refreshSaved();
      setReading({ bytes: await book.save(), title, fileName: partFileName(c.title || 'Concert', 'Part book') });
    } catch (err) {
      setPartError(err instanceof PartUnavailable ? err.message : BOOK_NO_SIGNAL);
    } finally {
      setOpening('');
    }
  }

  async function download(path: string, label: string, pieceTitle: string): Promise<Uint8Array> {
    if (preview && storage) return new Uint8Array(await (await getBlob(storageRef(storage, path))).arrayBuffer());
    const url = endpoint('memberPart');
    const user = auth?.currentUser;
    if (!preview && url && user) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
      });
      // The Hub answered: its own words, never "check your internet". A 4xx
      // refuses; a 5xx still lets a kept copy open (partAnswerError).
      if (!res.ok) throw partAnswerError(res.status, await res.json().catch(() => null));
      return new Uint8Array(await res.arrayBuffer());
    }
    if (import.meta.env.VITE_FIXTURES) {
      // The fixture's sample stands in for Storage, so it needs "the network" too.
      if (!navigator.onLine) throw new Error('offline');
      const { fixturePartPdf } = await import('../hooks/fixturePartPdf');
      return fixturePartPdf(label, pieceTitle);
    }
    throw new Error('no storage');
  }

  async function openPart(part: { path: string; label: string; sha256?: string }, pieceTitle: string) {
    setPartError('');
    setOpening(part.path);
    const title = `${pieceTitle}: ${part.label}`;
    const fileName = partFileName(pieceTitle, part.label);
    if (!preview) recordActivity('part.open', title);
    try {
      const kept = uid ? await getPart(uid, part.path).catch(() => undefined) : undefined;
      if (kept && !isUpdated(kept, part.sha256)) { setReading({ bytes: kept.bytes, title, fileName }); return; }
      try {
        const bytes = await download(part.path, part.label, pieceTitle);
        // A full or private-mode disk still lets them read it now.
        if (uid) await putPart(uid, { path: part.path, label: part.label, pieceTitle, bytes }).catch(() => {});
        refreshSaved();
        setReading({ bytes, title, fileName });
      } catch (err) {
        if (err instanceof PartRefused) setPartError(err.message);
        else if (kept) {
          const note = err instanceof PartUnavailable
            ? 'Your saved copy. A newer one is up; the Hub could not send it just now.'
            : 'Your saved copy. A newer one is up: open it again with internet.';
          setReading({ bytes: kept.bytes, title, fileName, note });
        } else setPartError(err instanceof PartUnavailable ? err.message : PART_NO_SIGNAL);
      }
    } finally {
      setOpening('');
    }
  }

  // "I accept" (#contract-accept): one tap opens the confirm step, the second
  // signs. The page sends the terms it showed (termsSeen); the function
  // refuses with 409 if the office changed them since, and the page reloads.
  const [confirming, setConfirming] = useState('');
  const [accepting, setAccepting] = useState('');
  const [acceptNote, setAcceptNote] = useState<{ id: string; text: string } | null>(null);

  // "Either party may print a copy from the Hub" (the agreement, section 12):
  // the staff sheet's own printed page (ContractPrintSheet), drawn from this
  // projected contract only, in an off-screen host per contract.
  const printHosts = useRef(new Map<string, HTMLDivElement>());
  function printContract(c: Contract) {
    const el = printHosts.current.get(c.id);
    if (el) printViaPopup(`${ORG.brandName} contract, ${firstLast(c.personnelName)}`, el.outerHTML);
  }

  async function accept(c: Contract) {
    setAcceptNote(null);
    const url = endpoint('memberContractAccept');
    const user = auth?.currentUser;
    if (!url || !user) {
      // A fixture build has no Hub to ask: show the result on this page only.
      if (FIXTURES_ON) markSigned(c.id);
      else setAcceptNote({ id: c.id, text: 'That did not reach the Hub. Reload the page and try again.' });
      setConfirming('');
      return;
    }
    setAccepting(c.id);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId: c.id, seen: termsSeen(c as unknown as Record<string, unknown>) }),
      });
      const data = await res.json().catch(() => null) as { ok?: boolean; signedAt?: number; message?: string } | null;
      if (res.ok && data?.ok) markSigned(c.id, data.signedAt);
      else {
        setAcceptNote({ id: c.id, text: data?.message ?? 'That did not work. Try again in a moment.' });
        if (res.status === 409) reload();
      }
    } catch {
      setAcceptNote({ id: c.id, text: 'That did not reach the Hub. Check your internet and try again.' });
    } finally {
      setAccepting('');
      setConfirming('');
    }
  }

  // Ask FIRST; Cancel keeps the session and every saved part. Nothing is
  // cleared here: AuthGate's auth listener deletes the parts once the session
  // has really ended, so its own question (unsent changes, offline) can still
  // be answered Cancel with the parts kept.
  function leave() {
    if (preview) { signOut(); return; } // back to the Admin Panel; nothing to clear
    if (!window.confirm(signOutQuestion(saved.length))) return;
    signOut();
  }

  const keptByPath = new Map(saved.map(p => [p.path, p]));
  const livePaths = new Set(myParts.flatMap(x => x.parts.map(p => p.path)));
  const savedOnly = saved.filter(p => !livePaths.has(p.path));
  // Concert night (Grant, 2026-12-11): the Next call card turns to the stage,
  // with tonight's part book and two quiet facts, each shown only when true.
  const stage = tonight?.type === 'Concert' ? tonight : undefined;
  const stageBook = stage ? books.find(b => b.concert.id === stage.id) : undefined;
  const stageParts = stageBook ? stageBook.parts.flatMap(e => ('part' in e ? [e.part] : [])) : [];
  const stageFacts = stage ? readyFacts(
    contracts.filter(c => calledIds([c], stage, events).has(personnelId)),
    concertPieces(pieces, stage).map(p => ({
      tacet: p.tacet,
      posted: !!p.memberParts?.some(m => m.role === 'part'),
      saved: partsOn(p, [stage]).map(x => { const k = keptByPath.get(x.path); return !!k && !isUpdated(k, x.sha256); }),
    })),
  ) : [];
  const chip: React.CSSProperties = { fontSize: 11, fontWeight: 800, padding: '1px 6px', borderRadius: 999, marginLeft: 6 };
  const muted: React.CSSProperties = { fontSize: 13, color: 'var(--dir-text-muted)' };
  const systemDark = useSystemDark();
  const name = person?.preferredName || (person?.name ? firstLast(person.name) : preview ? '' : user.displayName ?? '');

  // The menu (Grant, 2026-12-04: "a menu that shows up on the left that would
  // scroll to that area on the page"): one entry per section on the page.
  const sections = [
    { id: 'm-next', label: 'Next call', Icon: CalendarClock, on: true },
    { id: 'm-office', label: 'Messages', Icon: MessageCircle, on: !!preview || (!!view && !!personnelId) },
    { id: 'm-requests', label: 'Requests', Icon: Inbox, on: !!view && !!personnelId },
    { id: 'm-forms', label: 'Forms', Icon: ClipboardList, on: forms.length > 0 },
    { id: 'm-program', label: 'Program', Icon: ListMusic, on: programs.length > 0 },
    { id: 'm-parts', label: 'My parts', Icon: Music, on: true },
    { id: 'm-pay', label: 'Contract and pay', Icon: ClipboardSignature, on: true },
  ].filter(s => s.on);
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => (shell.current ? liquidTap(shell.current) : undefined), []);
  const landed = !!view;
  useEffect(() => { if (landed && shell.current) liquidArrive(shell.current); }, [landed]);
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(false); // a tap on the menu holds its answer until the player scrolls by hand
  const [here, setHere] = useState('m-next');

  // The section under the menu: the last heading past the top of the page, or
  // the last section once the page is at its end (a short one never reaches the top).
  function spy() {
    const box = scroller.current;
    if (!box || pinned.current) return;
    const line = box.getBoundingClientRect().top + 120;
    let id = sections[0].id;
    for (const s of sections) {
      const top = document.getElementById(s.id)?.getBoundingClientRect().top;
      if (top !== undefined && top <= line) id = s.id;
    }
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 4) id = sections[sections.length - 1].id;
    setHere(id);
  }

  function jump(e: React.MouseEvent, id: string) {
    e.preventDefault(); // no #hash: Back stays Back on a Home Screen app
    const heading = document.getElementById(id);
    if (!heading) return;
    pinned.current = true;
    setHere(id);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    (heading.closest('section') ?? heading).scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    heading.setAttribute('tabindex', '-1'); // keyboard and screen readers carry on from the section
    heading.focus({ preventScroll: true });
  }
  const byHand = () => { pinned.current = false; };

  // On a phone the menu is a strip wider than the screen: keep the lit entry in it.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const strip = navRef.current;
    const lit = strip?.querySelector<HTMLElement>('[aria-current]');
    if (!strip || !lit || strip.scrollWidth <= strip.clientWidth) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.scrollTo({ left: lit.offsetLeft - 16, behavior: still ? 'auto' : 'smooth' });
  }, [here]);

  return (
    // flex (the base .dir-app column), not the staff shell's grid: from 1024px .dir-app saves a column for the nav rail,
    // which a player has none of. Not block: .dir-app is 100dvh + overflow hidden, and only as a flex column does
    // .dir-content shrink to scroll; as a block the page would not scroll on a laptop (Dec 2026).
    // Follows the phone's light/dark like the staff shell; without it <html>
    // went dark and the header took the dark gold over a light page.
    <div ref={shell} className="dir-app dir-member" data-dir-theme={systemDark ? 'dark' : undefined} style={{ display: 'flex' }}>
      <header className="dir-header">
        <div className="dir-header-brand">
          <img src={`${import.meta.env.BASE_URL}${ORG.markFile}`} alt={ORG.orgShortName} className="dir-header-mark" />
          <div>
            <div className="dir-header-title">{name || ORG.appName}</div>
            <div className="dir-header-sub">
              {[person?.section || person?.instrument, person ? seatLabel(person) : ''].filter(Boolean).join(' · ') || ORG.orgShortName}
            </div>
          </div>
        </div>
        <button className="dir-header-icon-btn dir-member-signout" onClick={leave} aria-label={preview ? 'Back to Admin Panel' : undefined} title={preview ? 'Back to Admin Panel' : undefined}>
          <LogOut size={18} aria-hidden /> <span>{preview ? 'Back' : 'Sign out'}</span>
        </button>
      </header>

      <div className="dir-content" ref={scroller} onScroll={spy} onWheel={byHand} onTouchStart={byHand} onKeyDown={byHand}>
        <div className="dir-member-layout">
          <nav ref={navRef} className="dir-member-nav no-print" aria-label="On this page">
            {sections.map(({ id, label, Icon }) => (
              <a key={id} href={`#${id}`} aria-current={here === id ? 'location' : undefined} onClick={e => jump(e, id)}>
                <Icon size={16} aria-hidden /> {label}
              </a>
            ))}
          </nav>

          <main className="dir-member-main">
            {error && <p role="alert" style={{ ...muted, color: '#b91c1c' }}>{error}</p>}
            {!partsReady && !error && (
              <div className="dir-member-skel" role="status" aria-label="Loading your details">
                <div style={{ width: '40%' }} /><div style={{ width: '75%', height: 28 }} /><div style={{ width: '55%' }} /><div style={{ width: '90%' }} />
              </div>
            )}
            {!preview && <InstallCoach />}

            {/* ── Next call: a .dir-today-card, so it is the look's hero pane
                 (its frost and its slow shine, hub2Glass.css §4) ── */}
            <section className={`dir-today-card dir-member-hero${tonight ? ' dir-member-tonight' : ''}${stage ? ' dir-member-stage' : ''}`} aria-labelledby="m-next">
              <div>
                <h2 id="m-next"><CalendarClock size={16} aria-hidden /> {tonight ? (tonight.type === 'Concert' ? 'Concert today' : 'Today') : 'Next call'}</h2>
                {/* A cancelled call before the next one (tonight's, most often) leads the card. */}
                {callsReady && ahead.map(e => (
                  <div key={e.id} className="dir-member-row" role="note">
                    <div>
                      <div className="dir-member-row-title"><s>{e.title || e.type}</s><CallMarks e={e} /></div>
                      <div style={muted}>{e.date === today ? 'Today' : shortDay(e.date)}{callTimes(e) ? ` · ${callTimes(e)}` : ''}</div>
                    </div>
                  </div>
                ))}
                {!callsReady ? null : !next ? (
                  <p style={muted}>{ahead.length ? 'No other calls on the schedule for you yet.' : 'No calls on the schedule for you yet.'}</p>
                ) : (
                  <>
                    <p className="dir-member-hero-title">{next.title || next.type}<CallMarks e={next} /></p>
                    {stage && stageTimes(stage).length ? (
                      <div className="dir-member-stage-times">
                        {stageTimes(stage).map(t => (
                          <p key={t.label} className={t.label === 'Call' ? 'dir-member-stage-call' : undefined}>
                            <small>{t.label}</small>
                            <span>{t.time}{t.ampm && <small> {t.ampm}</small>}</span>
                          </p>
                        ))}
                      </div>
                    ) : (
                      <p className="dir-member-hero-when">{[dayLabel(next.date), callTimes(next)].filter(Boolean).join(' · ')}</p>
                    )}
                    {(next.location || next.venueAddress?.trim() || next.dress) && (
                      <div className="dir-member-hero-facts">
                        {(next.location || next.venueAddress?.trim()) && (
                          <span><MapPin size={14} aria-hidden /> {[next.location, next.venueAddress?.trim()].filter(Boolean).join(', ')}</span>
                        )}
                        {next.venueAddress?.trim() && (
                          <a href={`https://maps.google.com/?q=${encodeURIComponent(next.venueAddress.trim())}`} target="_blank" rel="noreferrer">Open in Maps</a>
                        )}
                        {next.dress && <span>Dress: {next.dress}</span>}
                      </div>
                    )}
                    {next.notes && <p className="dir-member-hero-notes">{next.notes}</p>}
                    {ORG.dayOfPhone && (
                      <p className="dir-member-hero-call">
                        <Phone size={14} aria-hidden /> Running late or can't make it on the day? Call {ORG.dayOfPhone.name}:{' '}
                        <a href={`tel:${ORG.dayOfPhone.phone.replace(/[^\d+]/g, '')}`}>{ORG.dayOfPhone.phone}</a>
                      </p>
                    )}
                    {stage && (stageBook || stageFacts.length > 0) && (
                      <div className="dir-member-stage-ready">
                        {stageBook && (
                          <button className="dir-member-stage-book" onClick={() => { void openBook(stageBook.concert, stageBook.parts); }} disabled={opening === `book:${stage.id}`}>
                            <FileDown size={20} aria-hidden />
                            <span>{opening === `book:${stage.id}` ? 'Building…' : 'Part book'}</span>
                            <small>{stageParts.length === 1 ? '1 part' : `${stageParts.length} parts`}, program order</small>
                          </button>
                        )}
                        {stageFacts.length > 0 && (
                          <ul aria-label="Ready for tonight">
                            {stageFacts.map(f => <li key={f}><Check size={14} aria-hidden /> {f}</li>)}
                          </ul>
                        )}
                      </div>
                    )}
                    {tonightParts.length > 0 && (
                      <div className="dir-member-tonight-parts" aria-label="Your parts for today">
                        {tonightParts.flatMap(({ piece, parts }) => parts.map(part => (
                          <button key={part.path} className="dir-tool-btn" onClick={() => { void openPart(part, piece.title); }} disabled={opening === part.path}>
                            <FileDown size={14} /> {opening === part.path ? 'Opening…' : `${piece.title}: ${part.label}`}
                          </button>
                        )))}
                      </div>
                    )}
                    {after.length > 0 && (
                      <ul className="dir-member-list" aria-label="After that">
                        {after.map(e => (
                          <li key={e.id} className="dir-member-row" style={{ fontSize: 14 }}>
                            <div>{isCancelled(e) ? <s>{e.title || e.type}</s> : e.title || e.type}<CallMarks e={e} /></div>
                            <span style={muted}>{[shortDay(e.date), callTimes(e)].filter(Boolean).join(' · ')}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>
            </section>

            {/* ── Messages from the office, and my section's chat link (#messages) ── */}
            {preview ? (
              <section aria-labelledby="m-office">
                <h2 id="m-office"><MessageCircle size={16} aria-hidden /> Messages</h2>
                <p style={muted}>Messages with the office show here. Left out of Musician view, so opening this page never marks a player's messages read.</p>
              </section>
            ) : view && personnelId && (
              <MemberMessages personnelId={personnelId} section={person?.section ?? ''} mutedStyle={muted} />
            )}

            {/* ── Time off and part requests (#member-requests) ── */}
            {view && personnelId && (
              <MemberRequests personnelId={personnelId} personnelName={person?.name ?? name} calls={calls} pieces={pieces} preview={!!preview}
                mutedStyle={muted} />
            )}

            {/* ── Forms to fill in (the office's "Any player with the link" forms) ── */}
            {forms.length > 0 && (
              <section aria-labelledby="m-forms">
                <h2 id="m-forms"><ClipboardList size={16} aria-hidden /> Forms</h2>
                {forms.map(f => (
                  <div key={f.id} className="dir-member-row">
                    <div>
                      <div className="dir-member-row-title">{f.title}</div>
                      {f.deadline && <div style={muted}>Answers needed by {formatDate(f.deadline, { weekday: 'short', month: 'short', day: 'numeric' })}</div>}
                    </div>
                    <a className="dir-btn dir-btn-primary" href={`${import.meta.env.BASE_URL.replace(/\/$/, '')}${formPath(f.id)}`}>Fill it in</a>
                  </div>
                ))}
              </section>
            )}

            {/* ── Program: every piece on my coming concerts; the icon and count
                 say music is posted (any chair), nothing when none yet. ── */}
            {programs.length > 0 && (
              <section aria-labelledby="m-program">
                <h2 id="m-program"><ListMusic size={16} aria-hidden /> Program</h2>
                {programs.map(({ concert, list }) => (
                  <div key={concert.id} style={{ marginBottom: 8 }}>
                    <div className="dir-member-sub">{concert.title || 'Concert'} · {formatDate(concert.date, { weekday: 'short', month: 'short', day: 'numeric' })}</div>
                    {leadOn(concert.id) && <div className="dir-member-row-title" style={{ fontSize: 14 }}>You are principal, {leadOn(concert.id)}</div>}
                    {list.map(p => (
                      <div key={p.id} className="dir-member-row">
                        <div>
                          <div className="dir-member-row-title">{p.title}</div>
                          {p.composer && <div style={muted}>{p.composer}</div>}
                        </div>
                        {p.memberParts?.length ? (
                          <span className="dir-rep-parts" title={`${p.memberParts.length} parts posted`} aria-label={`${p.memberParts.length} parts posted`}>
                            <FileMusic size={14} aria-hidden />{p.memberParts.length}
                          </span>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ))}
              </section>
            )}

            {/* ── My parts ── */}
            <section aria-labelledby="m-parts">
              <h2 id="m-parts"><Music size={16} aria-hidden /> My parts</h2>
              {!partsReady ? null : myParts.length === 0 && savedOnly.length === 0 ? (
                <p style={muted}>No parts are up for your chair yet. The librarian posts them here.</p>
              ) : (
                myParts.map(({ piece, parts }) => (
                  <div key={piece.id} className="dir-member-row">
                    <div>
                      <div className="dir-member-row-title">{piece.title}</div>
                      <div style={muted}>{piece.composer}</div>
                    </div>
                    <div className="dir-member-parts">
                      {parts.map((part, i) => {
                        const kept = keptByPath.get(part.path);
                        return (
                          <Fragment key={part.path}>
                            {part.also && part.also !== parts[i - 1]?.also && <div style={{ ...muted, fontSize: 12 }}>Also on {part.also}</div>}
                            <button className="dir-tool-btn" style={{ minHeight: 44 }} onClick={() => { void openPart(part, piece.title); }} disabled={opening === part.path}>
                              <FileDown size={14} /> {opening === part.path ? 'Opening…' : part.label}
                              {part.assigned && <span style={{ ...chip, border: '1px solid var(--dir-border)', color: 'var(--dir-text-muted)' }}>Assigned for this concert</span>}
                              {isUpdated(kept, part.sha256) ? <span style={{ ...chip, background: '#b45309', color: '#fff' }}>Updated</span>
                                : kept ? <span style={{ ...chip, border: '1px solid var(--dir-border)', color: 'var(--dir-text-muted)' }}>Saved</span> : null}
                            </button>
                          </Fragment>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
              {books.map(({ concert, parts }) => (
                <div key={concert.id} className="dir-member-row">
                  <div>
                    <div className="dir-member-row-title">{concert.title || 'Concert'}</div>
                    <div style={muted}>{formatDate(concert.date, { weekday: 'short', month: 'short', day: 'numeric' })} · all {parts.filter(e => 'part' in e).length} parts, program order</div>
                  </div>
                  <button className="dir-tool-btn" style={{ minHeight: 44 }} onClick={() => { void openBook(concert, parts); }} disabled={opening === `book:${concert.id}`}>
                    <FileDown size={14} /> {opening === `book:${concert.id}` ? 'Building…' : 'Part book'}
                  </button>
                </div>
              ))}
              {savedOnly.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <div style={muted}>Saved on this phone</div>
                  {savedOnly.map(p => (
                    <div key={p.key} className="dir-member-row">
                      <div className="dir-member-row-title">{p.pieceTitle}</div>
                      <button className="dir-tool-btn" style={{ minHeight: 44 }} onClick={() => { void openPart(p, p.pieceTitle); }} disabled={opening === p.path}>
                        <FileDown size={14} /> {opening === p.path ? 'Opening…' : p.label}
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {partError && <p role="alert" style={{ ...muted, color: '#b91c1c', marginTop: 8 }}>{partError}</p>}
            </section>

            {/* ── My contract and pay ── */}
            <section aria-labelledby="m-pay">
              <h2 id="m-pay"><ClipboardSignature size={16} aria-hidden /> My contract and pay</h2>
              {!view ? null : contracts.length === 0 ? (
                <p style={muted}>No contract yet. The office will send it.</p>
              ) : contracts.map(c => {
                const mine = payments.filter(p => p.contractId === c.id);
                const total = contractTotalCents(c);
                const words = contractWords(c, mine);
                // The office's own agreement, its figures filled in (#contract-accept).
                const terms = c.termsText?.trim() && c.status !== 'Void' ? resolveContractTokens(c.termsText, c, ORG.orgFullName) : '';
                const offer = c.status === 'Sent' && !!terms;
                return (
                  <div key={c.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--dir-border)' }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span className={`dir-contract-pill ${c.status}`}>{words.pill}</span>
                      <span style={{ fontWeight: 700 }}>{c.position}{c.season ? ` · ${c.season}` : ''}</span>
                    </div>
                    {total != null && <div style={{ fontSize: 14, marginTop: 6 }}>Estimated total {formatCents(total)}</div>}
                    {words.note && <div style={{ fontSize: 14, marginTop: 4 }}>{words.note}</div>}
                    <div style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>{words.line}</div>
                    {mine.map(p => (
                      <div key={p.id} style={muted}>
                        {formatDate(p.paidOn, { month: 'short', day: 'numeric' })}: {formatCents(p.amountCents)} by {PAY_METHOD_LABEL[p.method] ?? p.method}{p.reference ? ` (${p.reference})` : ''}
                      </div>
                    ))}
                    {terms && (
                      <details className="dir-member-agreement" open={offer}>
                        <summary>The agreement</summary>
                        <div className="dir-contract-terms"><NotesText text={terms} /></div>
                      </details>
                    )}
                    {offer && (confirming === c.id ? (
                      <div className="dir-member-accept" role="group" aria-label="Confirm your signature">
                        <p>Tapping Accept and sign is your signature: it signs the agreement above in your name, {firstLast(c.personnelName)}.</p>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {/* autoFocus: this step replaces the button that had focus */}
                          <button className="dir-btn dir-btn-primary" autoFocus disabled={!!preview || accepting === c.id} onClick={() => { void accept(c); }}>
                            {accepting === c.id ? 'Signing…' : 'Accept and sign'}
                          </button>
                          <button className="dir-btn dir-btn-ghost" disabled={accepting === c.id} onClick={() => setConfirming('')}>Not yet</button>
                        </div>
                      </div>
                    ) : (
                      <button className="dir-btn dir-btn-primary dir-member-accept-btn" disabled={!!preview} onClick={() => { setAcceptNote(null); setConfirming(c.id); }}>
                        <ClipboardSignature size={15} aria-hidden /> I accept
                      </button>
                    ))}
                    {acceptNote?.id === c.id && <p role="alert" style={{ ...muted, color: '#b91c1c', marginTop: 8 }}>{acceptNote.text}</p>}
                    {canPrintContract(c) && (
                      <>
                        <button className="dir-tool-btn dir-member-print-btn" onClick={() => printContract(c)}>
                          <Printer size={15} aria-hidden /> Print or save a copy
                        </button>
                        {/* Off-screen, never display:none (.dir-signup-print-host). */}
                        <div className="dir-signup-print-host" aria-hidden="true">
                          <div ref={el => { if (el) printHosts.current.set(c.id, el); else printHosts.current.delete(c.id); }}>
                            <ContractPrintSheet contract={c} />
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
              {view?.contact.payMethod ? (
                <p style={{ ...muted, marginTop: 10, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <Wallet size={13} /> Paid by {PAY_METHOD_LABEL[view.contact.payMethod as keyof typeof PAY_METHOD_LABEL] ?? String(view.contact.payMethod)}
                  {view.contact.payHandle ? ` to ${String(view.contact.payHandle)}` : ''}. Wrong? Tell the office.
                </p>
              ) : null}
            </section>
          </main>
        </div>
      </div>
      {reading && (
        <Suspense fallback={null}>
          <PartReader bytes={reading.bytes} title={reading.title} fileName={reading.fileName} note={reading.note} onClose={() => setReading(null)} />
        </Suspense>
      )}
    </div>
  );
}
