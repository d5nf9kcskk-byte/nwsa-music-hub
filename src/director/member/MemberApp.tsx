import '../director.css';
import '../uiUpdates.css';
import '../dirShell.css';
import '../hub2Staff.css'; // the look's staff rules, which the page had from the staff app before it loaded alone
import '../personnel/personnel.css';
import './memberScale.css';
import './member.css';
import '../signups/signups.css'; // the printed contract's sheet and its off-screen host
import { Fragment, lazy, Suspense, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { LogOut, BookOpen, ChevronRight, CalendarClock, CalendarDays, Music, FileMusic, Library as LibraryIcon, ClipboardSignature, ClipboardList, Wallet, FileDown, MapPin, MessageCircle, Inbox, Phone, Printer, Check, Bell, Megaphone, Paperclip, Link2, X, LifeBuoy, ChevronDown } from 'lucide-react';
import { ref as storageRef, getBlob } from 'firebase/storage';
import { auth, storage } from '../firebaseAuth';
import { useEvents } from '../hooks/useEvents';
import { useRepertoire } from '../hooks/useRepertoire';
import { useSignupForms } from '../hooks/useSignups';
import { useAnnouncements, useMinuteTick, visibleAnnouncements } from '../hooks/useAnnouncements';
import { useMyRequests } from '../hooks/useMemberRequests';
import { ClampedText } from '../../shared/ClampedText';
import { useModalA11y } from '../../shared/useModalA11y';
import { fmtMonthDay } from '../../shared/dates';
import { ShareButton } from '../../shared/ShareButton';
import { announcementDownloads, announcementPictures } from '../../shared/announcementMedia';
import { formPath } from '../../shared/formLink';
import { FIXTURES_ON } from '../hooks/fixtures';
import {
  FIXTURE_CONCERT_PERSONNEL, FIXTURE_CONTRACTS, FIXTURE_MEMBER_PERSONNEL_ID, FIXTURE_PAYMENTS, FIXTURE_PERSONNEL, FIXTURE_PERSONNEL_CONTACTS, FIXTURE_SERVICE_ATTENDANCE,
} from '../hooks/fixturesAdult';
import { ROSTER_ENDED, isStringBook, memberView, pieceParts, callsUntil, orgClock, sectionWriterUntil, type MemberView } from '../../shared/memberView';
import { MARK_IMAGES, clearParts, deletePart, forgetOpen, getPart, isUpdated, listParts, openingLabel, openPlace, partFileName, listCheckedParts, putPart, readPart, rememberOpen, rememberOwner, rememberedOwner, sha256Hex, type OpenWhat, type StoredPart } from './partStore';
import { bookSpans, markKey, partWords, pieceStarts, wholePart, type BookPiece, type LayerSeat, type ReaderMarks } from './markings';
import type { ScoreDoor } from './StudyView';
import { calledIds, withPodium } from '../personnel/personnelOrder';
import { displayName, firstName } from '../../shared/personName';
import { concertPieces, partBookEntries, type BookEntry } from '../personnel/concertRoster';
import { formatCents } from '../personnel/contractMoney';
import { resolveContractTokens } from '../personnel/contractTerms';
import { CompensationTable, ContractPrintSheet } from '../personnel/ContractSheet';
import { printViaPopup } from '../../shared/printPopup';
import { termsSeen } from '../../shared/contractAccept';
import { partRights, rightsBlock, type PartRights } from '../../shared/partRights';
import { NotesText } from '../../public/components/NotesText';
import { formatDate } from '../utils';
import {
  BOOK_NO_SIGNAL, PART_NO_SIGNAL, PartRefused, PartUnavailable, bookRows, bookWords, callLine, callPlan, callTimes, canPrintContract, chairLine, chairOnFile, coachApplies, coachDismissed, DOWNLOAD_NOT_KEPT, downloadStopped, downloadUnchecked, homeScreenFirst, thisDevice,
  contractHeading, contractOrder, contractTap, contractWords, feeWords, isCancelled, isChanged, noteRepeatsTag, offersTimeOff, pageContractCalls, partAnswerError, playerEnsembleIds, playerForms,
  readyFacts, setCoachDismissed, signOutQuestion, stageTimes, TIME_OFF_WORDS, timeOffOn, wasLine, zoneName,
  feeBreakdown, pieceState, PIECE_WORDS, PIECE_MARK, playerSections,
} from './playerPage';
import { pieceRowId, requestRowId, timeOffRequestId, type RequestOpens } from './playerPage';
import { PAY_METHOD_LABEL, type CalendarEvent, type Contract, type Payment, type Personnel, type RepertoirePiece } from '../types';
import { ORG } from '../../org';
import { MemberMessages } from '../office/MemberMessages';
import { MemberRequests } from './MemberRequests';
import { BookButton } from './ConcertBooks';
import { InstallCoach } from './InstallCoach';
import { MemberAlerts } from './MemberAlerts';
import { PlayerTodo } from './PlayerTodo';
import { TextSizeButton } from './TextSize';
import { usePlayerTour } from './PlayerTour';
import { SectionChairs } from './SectionChairs';
import { sectionDesks, type MemberSection } from '../../shared/sectionLead';
import { applyPartChange } from '../personnel/partAssignment';
import { PlayerHelp } from './PlayerHelp';
import { liquidArrive, liquidTap } from './liquidTap';
import { recordActivity } from '../hooks/useActivityLog';
import { Link } from 'react-router';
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

/** The reader's own file did not load (no signal at the venue, or an update
 *  mid-way): its plain message, never the crash screen. A failed load stays
 *  failed until the page reloads, so Try again reloads the app. */
function ReaderUnavailable({ title, onClose }: { title: string; onClose: () => void }) {
  const panel = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  return (
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="dir-part-reader">
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px', minHeight: 48, borderBottom: '1px solid var(--dir-border)' }}>
        <button data-autofocus onClick={onClose} aria-label="Close the part" title="Close"
          style={{ minWidth: 44, minHeight: 44, display: 'grid', placeItems: 'center', background: 'transparent', border: 0, borderRadius: 8, color: 'inherit', cursor: 'pointer' }}>
          <X size={22} />
        </button>
        <div className="dir-part-reader-title">{title}</div>
      </header>
      <div className="dir-part-reader-failed">
        <p>This part will not open here. Try again reloads the app, then open the part again.</p>
        <div><button type="button" className="dir-tool-btn" style={{ minHeight: 44, padding: '0 12px', fontSize: 'var(--m-15)', fontWeight: 700 }} onClick={() => location.reload()}>Try again</button></div>
      </div>
    </div>
  );
}

/** Set once the player has read the stage card's one-time guide. */
const STAGE_GUIDE_KEY = 'hub.stage.guide';

declare const __ORG_READER__: 'on' | 'read-only' | 'off';
/** The reader add-on is in this build (#reader-addon): on or read-only. Off, a part is handed over as a file (PartFile) and no marks code ships. */
const READS = __ORG_READER__ !== 'off';
const PartReader = lazy(() => (READS ? import('./PartReader') : import('./PartFile')).catch(() => ({ default: ReaderUnavailable })));
/** My library (#reader-library): its code loads when the page shows it, never with the page. A failed load shows nothing. It is the reader's: no reader, no library. */
const Library = lazy(() => (READS ? import('./Library') : Promise.reject(new Error('no reader'))).catch(() => ({ default: () => null })));
/** My library on the player page (#reader-library): hidden from every player since 2026-12-19. Grant: "For now, hide
 *  my library from everyone's view. That's just confusing it all the more." Off, no menu row, no section, and the
 *  Library chunk never loads; nothing is deleted. Turning it back on is this one word. */
const LIBRARY_SHOWN = false;

/** What I play, never the books I only bow (#concertmaster): the concert's
 *  part book, Open my part, today's parts and the stage facts. */
const playing = <T extends { bowing: boolean }>(xs: T[]) => xs.filter(x => !x.bowing);

/** `opener`: the part's button, which takes focus back when the reader closes.
 *  `marks`: whose marks the reader keeps, and each part's path and the sha256
 *  of the copy that is open (#reader-markings). Absent in the Musician view. */
type Reading = { bytes: Uint8Array; title: string; fileName: string; note?: string; opener?: HTMLElement; marks?: ReaderMarks; pieces?: BookPiece[]; place: OpenWhat; startPage?: number; viewOnly?: true; set?: OnSet };
/** A single part's concert program for the reader's Setlist (#reader-setlist): each piece, and the part of theirs it opens. */
type SetPiece = { title: string; by?: string; mark?: string; part?: { path: string; label: string; sha256?: string }; paths: string[] };
type OnSet = { rows: SetPiece[]; at: Where };
/** Where a part was opened from: the Next call card, My parts, a part request, or the Program. */
type Where = 'top' | 'list' | 'requests';
/** Back where the player was (#reader-resume): the page, and whose marks were on it (the page may not know yet). */
type Back = { page: number; owner: string };
/** A part this device could not keep (private mode, a full disk). */
const NOT_KEPT = 'Not saved on this device, so it will need internet next time.';
const HIRE_BLOCKED = 'This part is hire material with no publisher permission in date. Ask the librarian.';
const WELCOMED_KEY = 'hub.member.welcomed';
/** Player view (#one-destination): whose marks these are, under the part's title. */
const PREVIEW_MARKS = 'Player view: what you mark here is yours, as in the Music Library, never this player\'s.';

function endpoint(name: 'memberHome' | 'memberPart' | 'memberContractAccept'): string {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  return projectId ? `https://us-central1-${projectId}.cloudfunctions.net/${name}` : '';
}

/** Before a Send to the section (#reader-layers): the Hub checks the seat and lets this player
 *  write that part's Section layer for a day. False: it refused. A throw: no answer. */
async function grantSection(path: string): Promise<boolean> {
  const url = endpoint('memberPart');
  const user = auth?.currentUser;
  // A fixture build has no Hub to ask.
  if (!url || !user) return !!import.meta.env.VITE_FIXTURES;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, grant: true }),
    signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(15000) : undefined,
  });
  // No answer worth the name (signed out, the Hub down) is not a refusal: the reader says "not sent", not "not yours".
  if (!res.ok && res.status !== 404) throw new Error(`grant ${res.status}`);
  return res.ok && (await res.json().catch(() => null) as { writer?: boolean } | null)?.writer === true;
}

/** The reader's shared layers were refused on a kept copy (#reader-layers): the Hub checks the part is this
 *  player's and notes it, so the rules let them read its layers. True: listen again. */
async function handedPart(path: string): Promise<boolean> {
  const url = endpoint('memberPart');
  const user = auth?.currentUser;
  // Only a part the Hub posts has shared layers: a piece of the player's own library has none to ask for.
  if (!url || !user || !path.startsWith('members/parts/')) return false;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, handed: true }),
    signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(15000) : undefined,
  });
  return res.ok;
}

function fixtureView(): MemberView {
  const id = FIXTURE_MEMBER_PERSONNEL_ID;
  // A principal's section (#principal-assign), as memberHome adds it: the fixture players with a live contract are called.
  const called = new Set(FIXTURE_CONTRACTS.filter(c => c.status !== 'Draft' && c.status !== 'Void').map(c => c.personnelId));
  const sections = sectionDesks(id, FIXTURE_CONCERT_PERSONNEL.map(c => ({ id: c.id, data: c as unknown as Record<string, unknown> })),
    FIXTURE_PERSONNEL.map(p => ({ id: p.id, data: p as unknown as Record<string, unknown> })), () => called);
  return { ...fixtureMember(id), ...(sections.length ? { sections } : {}) };
}

function fixtureMember(id: string): MemberView {
  return memberView(id,
    FIXTURE_PERSONNEL.find(p => p.id === id) as unknown as Record<string, unknown> | undefined,
    FIXTURE_PERSONNEL_CONTACTS[id] as unknown as Record<string, unknown> | undefined,
    FIXTURE_CONTRACTS.map(c => ({ id: c.id, data: c as unknown as Record<string, unknown> })),
    FIXTURE_PAYMENTS.map(p => ({ id: p.id, data: p as unknown as Record<string, unknown> })),
    FIXTURE_CONCERT_PERSONNEL.map(c => ({ id: c.id, data: c as unknown as Record<string, unknown> })), [],
    FIXTURE_SERVICE_ATTENDANCE.map(m => ({ id: m.id, data: m as unknown as Record<string, unknown> })));
}

function useMemberView(preview?: MemberView) {
  const [view, setView] = useState<MemberView | null>(preview ?? (FIXTURES_ON && !auth ? fixtureView() : null));
  const [error, setError] = useState('');
  /** Archived (#roster-ended): memberHome answers 403 and nothing is served. */
  const [ended, setEnded] = useState(false);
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
    if (FIXTURES_ON && !auth) return; // fixtures: the view is built above
    const url = endpoint('memberHome');
    const user = auth?.currentUser;
    let gone = false;
    void (async () => {
      // Nowhere to ask, or nobody to ask as: say so, so the page (and its
      // menu, menuReady) never waits on an answer that cannot come.
      if (!url || !user) { if (!gone) setError('Your details did not load. Try again in a moment.'); return; }
      try {
        const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
        const data = await res.json().catch(() => null) as { ok?: boolean; view?: MemberView; message?: string; code?: string } | null;
        if (gone) return;
        if (res.ok && data?.ok && data.view) { setView(data.view); setError(''); setEnded(false); }
        else if (res.status === 403 && data?.code === ROSTER_ENDED) {
          // Their music goes with their place on the roster, from this device
          // too: on that one answer, never on a 403 alone.
          setView(null); setEnded(true); void clearParts();
          setError(data?.message ?? 'Your place on the roster has ended.');
        } else setError(data?.message ?? 'Your details did not load. Try again in a moment.');
      } catch {
        if (!gone) setError('That did not reach the Hub. Check your internet and try again.');
      }
    })();
    return () => { gone = true; };
  }, [preview, round]);
  // A Home Screen app has no reload button: the signal coming back is one.
  useEffect(() => {
    if (preview || !error || ended) return;
    window.addEventListener('online', reload);
    return () => window.removeEventListener('online', reload);
  }, [preview, error, ended, reload]);
  /** A principal's chair change (#principal-assign): asked of the Hub, then the page reads memberHome again.
   *  A fixture build has no Hub: the change is made to the page's own copy. */
  const assignChair = useCallback(async (eventId: string, pieceId: string, label: string, ids: string[] | null) => {
    const url = endpoint('memberPart');
    const user = auth?.currentUser;
    if (FIXTURES_ON && !auth) {
      setView(v => v && { ...v, sections: (v.sections ?? []).map(d => (d.eventId !== eventId ? d : {
        ...d, holders: applyPartChange(d.holders, { pieceId, label, ids, usualIds: [] }) as MemberSection['holders'],
      })) });
      return;
    }
    if (!url || !user) throw new Error('Not saved: sign in again, then try.');
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ assign: { eventId, pieceId, label, ids } }),
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(15000) : undefined,
    }).catch(() => null);
    if (!res) throw new Error('Not saved: that did not reach the Hub. Check your internet and try again.');
    const data = await res.json().catch(() => null) as { ok?: boolean; message?: string } | null;
    if (!res.ok || !data?.ok) throw new Error(data?.message ?? 'Not saved. Try again.');
    reload();
  }, [reload]);
  return { view, error, ended, reload, markSigned, assignChair };
}

/** "Ana Ruiz" from "Ruiz, Ana" or "Ruiz,Ana" (the app's one name parser). */
const firstLast = displayName;
const dayLabel = (d: string) => formatDate(d, { weekday: 'long', month: 'long', day: 'numeric' });
const shortDay = (d: string) => formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' });
// "6:00 PM" never breaks inside at a bigger text size (Coming up wrapped "6:00 / PM" at Largest).
const keepTimes = (s: string) => s.replace(/ (AM|PM)\b/g, '\u00a0$1');

/** "Cancelled" or "Changed" in words (never colour alone), the office's note,
 *  and what a moved call used to be. The tags are the staff Today screen's. */
function CallMarks({ e }: { e: CalendarEvent }) {
  const off = isCancelled(e);
  if (!off && !isChanged(e)) return null;
  const was = off ? '' : wasLine(e);
  // The body face, not the title's: these lines sit inside the hero title too.
  const line: React.CSSProperties = { display: 'block', fontFamily: 'var(--hub2-font-body, inherit)', fontSize: 'var(--m-15)', fontWeight: 500, letterSpacing: 0, lineHeight: 1.4, marginTop: 2 };
  const tag = off ? 'Cancelled' : 'Changed';
  return (
    <>
      {' '}<span className={`dir-today-tag ${off ? 'cancelled' : 'changed'}`} style={{ verticalAlign: 'middle' }}>{tag}</span>
      {e.changeNote?.trim() && !noteRepeatsTag(e.changeNote, tag) && <span style={line}>{e.changeNote.trim()}</span>}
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
export default function MemberApp({ user, signOut, preview, staff }: {
  user: User; signOut: () => void; preview?: MemberView;
  /** Player view only (#one-destination): the office member's own marks (staff:<uid>, the Music Library's) and, if
   *  they write it, the Orchestra layer. A part there opens with the same tools as everywhere, and writes nothing of the player's. */
  staff?: { owner: string; seat?: LayerSeat };
}) {
  const { view, error, ended, reload, markSigned, assignChair } = useMemberView(preview);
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
  // A year back as well, for a contract's own list of calls (#contract-calls),
  // past ones included. Everything else reads `events`, from today, exactly
  // the window the memberPart guard reads.
  // ponytail: a year back; a contract whose calls began earlier lists the last year's only.
  const since = useMemo(() => { const d = new Date(`${today}T12:00:00Z`); d.setUTCFullYear(d.getUTCFullYear() - 1); return d.toISOString().slice(0, 10); }, [today]);
  const { events: yearEvents, loading: eventsLoading } = useEvents({ from: since, to: until });
  const events = useMemo(() => yearEvents.filter(e => e.date >= today), [yearEvents, today]);
  const { pieces, loading: piecesLoading } = useRepertoire();
  // Hire parts with no publisher permission in date (#reader-addon, partRights):
  // never opened, fetched ahead or kept on this device. memberPart refuses them too.
  const rightsByPath = useMemo(() => new Map(pieces.flatMap(p => (p.memberParts ?? []).map(m => [m.path, partRights(m, p.partsLicence)] as const))), [pieces]);
  const blockedParts = useMemo(() => new Set([...rightsByPath].filter(([, r]) => rightsBlock(r, today)).map(([path]) => path)), [rightsByPath, today]);
  // A kept copy remembers its rights, so it is held back before the pieces load (a relaunch, no signal).
  const keptBlocked = (k: { rights?: PartRights } | undefined) => !!k && rightsBlock(k.rights, today) !== null;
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
  // The share of the part downloaded so far, while it comes in (readPart).
  const [progress, setProgress] = useState<number | undefined>();
  // Shown where the player tapped: the Next call card ('top') or My parts.
  const [partError, setPartError] = useState<{ text: string; at: Where } | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const uid = preview ? '' : user.uid || (FIXTURES_ON ? 'fixtures' : '');
  const [saved, setSaved] = useState<StoredPart[]>([]);
  // Sign out is being asked (leave): a second tap while the question is coming opens no second one.
  const leaving = useRef(false);
  // Only parts whose stored bytes still hash to their sha256: every tick on this page stands on that check.
  // `listed`: the first check has come back. Until then nothing is fetched ahead: every part would look missing.
  const [listed, setListed] = useState(false);
  const refreshSaved = useCallback(() => { if (uid) listCheckedParts(uid).then(p => { setSaved(p); setListed(true); }).catch(() => {}); }, [uid]);
  useEffect(refreshSaved, [refreshSaved]);
  // Pictures on the player's marks (#reader-pictures) kept on this device and not yet safely in the Hub go now, and
  // whenever the signal is back, whether or not a part is opened (read-only too: their links still come off). The
  // picture code loads only when one is waiting (a kept picture's label is empty once it is in the Hub).
  useEffect(() => {
    if (!uid || !READS) return;
    const go = () => {
      void listParts(uid, MARK_IMAGES).then(l => (l.some(p => p.label) ? import('./markImages').then(m => m.sendWaiting()) : undefined)).catch(() => {});
    };
    go();
    window.addEventListener('online', go);
    return () => window.removeEventListener('online', go);
  }, [uid]);
  // A kept copy of a blocked part is deleted the next time the page sees the card.
  useEffect(() => {
    const gone = uid ? saved.filter(k => blockedParts.has(k.path) || rightsBlock(k.rights, today)) : [];
    if (gone.length) void Promise.all(gone.map(k => deletePart(uid!, k.path).catch(() => {}))).then(refreshSaved);
  }, [uid, saved, blockedParts, today, refreshSaved]);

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
  // A call a podium contract covers is marked `podium`: the conductor gets its scores (#conductor-scores).
  const allCalls = useMemo(() => withPodium(events
    .filter((e: CalendarEvent) => e.date >= today && calledIds(contracts, e, events).has(personnelId))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? '')), contracts, personnelId, events),
  [events, contracts, personnelId, today]);
  // The calls I conduct: their books are score books.
  const conducted = useMemo(() => new Set(allCalls.filter(c => c.podium).map(c => c.id)), [allCalls]);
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
    // My own row always carries the `instrument` key (pieceParts), even where a
    // chair for that concert puts it in another section (#concert-chair); an
    // extra seat never does.
    const own = (seat?: { section?: string; instrument?: string }) => !seat || 'instrument' in seat;
    // `chair`: on a file printed for several chairs, the one I play ("Horn 3").
    const changes = (view?.partChanges ?? []).filter(c => c.pieceId === p.id);
    // `bowing`: a book to mark, not to play: a string book the concertmaster bows (#concertmaster), or another book of the section a principal leads (#reader-layers).
    // A score to study (#study-scores) is not a part of mine: it has its own list (studyScores), never a book or a kept copy.
    return pieceParts(view, p, on).filter(x => !x.study)
      .map(({ part, seat, assigned, bowing }) => ({ ...part, assigned: !!assigned, bowing: !!bowing, also: own(seat) ? '' : seat?.section ?? '', chair: chairOnFile(part.label, seat, changes) }))
      .sort((a, b) => (a.also ? 1 : 0) - (b.also ? 1 : 0) || a.also.localeCompare(b.also));
  }, [view]);
  // Scores to study (#study-scores): the same pieceParts answer the guard asks,
  // shown only in the in-app reader, so only where this build has it (READS).
  const studyScores = useCallback((p: RepertoirePiece, on: CalendarEvent[]) =>
    (READS ? pieceParts(view, p, on).filter(x => x.study).map(x => x.part) : []), [view]);
  // In concert order: the coming calls' programs, in date order, then any
  // piece on no program. Every piece on those programs has a row, parts or
  // not (pieceState says why there are none); a tacet placeholder is not
  // repertoire.
  // The concerts I lead a section on (#principal-assign), by piece: memberHome's own desks, never in the Player view.
  const desksFor = useCallback((piece: RepertoirePiece) => (preview ? [] : (view?.sections ?? []).filter(d => {
    const e = events.find(x => x.id === d.eventId);
    return !!e && concertPieces(pieces, e).some(p => p.id === piece.id);
  })), [preview, view, events, pieces]);
  const deskWhen = useCallback((eventId: string) => {
    const e = events.find(x => x.id === eventId);
    return e ? `${e.title || 'Concert'}, ${shortDay(e.date)}` : 'this concert';
  }, [events]);
  const myParts = useMemo(() => {
    const rank = new Map<string, number>();
    for (const c of calls) for (const p of concertPieces(pieces, c)) if (!rank.has(p.id)) rank.set(p.id, rank.size);
    return pieces
      .map(p => ({ piece: p, parts: partsOn(p, calls), scores: studyScores(p, calls) }))
      .filter(x => x.parts.length || x.scores.length || (rank.has(x.piece.id) && !x.piece.tacet))
      .sort((a, b) => (rank.get(a.piece.id) ?? rank.size) - (rank.get(b.piece.id) ?? rank.size));
  }, [calls, pieces, partsOn, studyScores]);

  // The score beside a part (#one-destination, Grant 2026-12-19: "multiple doors, one destination"): one table, by the
  // part's path, so the reader offers it on that part whichever door opened it, a book included (by the page's part).
  const scoreByPart = useMemo(() => {
    const m = new Map<string, { score: { path: string; label: string }; pieceTitle: string }>();
    for (const { piece, parts, scores } of myParts) if (scores[0]) for (const x of parts) m.set(x.path, { score: scores[0], pieceTitle: piece.title });
    return m;
  }, [myParts]);

  // The section I lead on this concert, if any (#section-principal).
  const leadOn = (eventId: string) => view?.chairs?.some(c => c.eventId === eventId && c.principal)
    ? view?.chairs?.find(c => c.eventId === eventId)?.section || person?.section || person?.instrument || 'your section'
    : view?.seats?.find(s => s.eventId === eventId && s.principal)?.section;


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
      return { concert: c, parts: partBookEntries(program, new Map(program.map(p => [p.id, playing(partsOn(p, [c]))]))) };
    })
    .filter(b => b.parts.length), [calls, pieces, partsOn]);

  // "Open my part" (#open-my-part): the next call's own parts in program
  // order, one tap from the card. A rehearsal with no program of its own
  // opens the next concert's book: that is what it rehearses.
  const openNext = useMemo(() => {
    if (!next) return null;
    const program = concertPieces(pieces, next);
    // The same parts the card lists under it (My parts' own, across my coming calls).
    const parts = partBookEntries(program, new Map(myParts.map(x => [x.piece.id, playing(x.parts)])));
    if (parts.length) return { call: next, parts };
    return books[0] ? { call: books[0].concert, parts: books[0].parts } : null;
  }, [next, pieces, myParts, books]);

  // Rehearsal order (reader plan, Phase 6): a coming rehearsal that carries
  // its own program (events/{id}.pieceIds) is a setlist nobody has to make:
  // my parts in that order, as one book. Nothing is stored; the call's
  // program is the list, so a change to it is a change here. The next call's
  // is on its card already (openNext), so this is for the ones after it, and
  // only where there are two parts or more to put in order.
  const orders = useMemo(() => calls.filter(c => c.type !== 'Concert' && c.id !== next?.id && Array.isArray(c.pieceIds) && c.pieceIds.length > 0)
    .map(c => ({ call: c, parts: partBookEntries(concertPieces(pieces, c), new Map(myParts.map(x => [x.piece.id, playing(x.parts)]))) }))
    .filter(o => o.parts.filter(e => 'part' in e).length > 1), [calls, next, pieces, myParts]);

  // My parts is ONE list (Grant, 2026-12-19: "Just put it all under the concert
  // order"): each coming concert in date order, its pieces in concert order,
  // with its whole book at the top. A rehearsal's own order rides at the top
  // of the concert it leads up to (the first one on or after its day); music
  // on no coming concert's program comes after, under Other music. `rowIds`:
  // a piece's address (pieceRowId) on its FIRST row only, so a request finds it.
  const music = useMemo(() => {
    const sections = programs.map(({ concert, list }) => ({ concert, list, book: books.find(b => b.concert.id === concert.id), before: [] as typeof orders }));
    const looseOrders: typeof orders = [];
    for (const o of orders) (sections.find(x => x.concert.date >= o.call.date)?.before ?? looseOrders).push(o);
    const onProgram = new Set(programs.flatMap(x => x.list.map(p => p.id)));
    const other = myParts.filter(x => !onProgram.has(x.piece.id));
    const rowIds = new Map<string, string>();
    const seen = new Set<string>();
    const place = (key: string, id: string) => { if (!seen.has(id)) { seen.add(id); rowIds.set(key, pieceRowId(id)); } };
    for (const s of sections) for (const p of s.list) place(`${s.concert.id}|${p.id}`, p.id);
    for (const x of other) place(`|${x.piece.id}`, x.piece.id);
    return { sections, other, looseOrders, rowIds };
  }, [programs, books, orders, myParts]);

  // A player's marks are theirs alone (#reader-markings): kept under their
  // roster row's id. The Player view writes nothing of the player's: there a
  // part opens with the office member's own marks (#one-destination).
  const marksOwner = !READS ? '' : preview ? staff?.owner ?? '' : personnelId;
  // My library is theirs under the same id (#reader-library). Remembered on
  // this device, so it lists and opens in a hall with no signal, where the
  // Hub cannot say who is signed in. Never in Musician view, and never
  // without the reader (#reader-addon).
  useEffect(() => { if (uid && marksOwner) rememberOwner(uid, marksOwner); }, [uid, marksOwner]);
  const libraryOwner = preview || !uid || !READS ? '' : marksOwner || rememberedOwner(uid);

  // The last thing asked for is the thing shown: an open that finishes after a later one began shows nothing.
  const openGen = useRef(0);
  const show = (gen: number, r: Reading) => { if (gen === openGen.current) setReading(preview && r.marks ? { ...r, note: r.note ?? PREVIEW_MARKS } : r); };

  /** `kind`: a concert's own book, or the Next call card's. `back`: where the player was, and whose marks (#reader-resume).
   *  `from`: the entry a tapped piece in the book's list starts at, so the book opens at its first page. */
  async function openBook(c: { id: string; title?: string; type?: string }, parts: BookEntry<{ path: string; label: string; sha256?: string }>[], at: Where, opener?: HTMLElement, kind: 'book' | 'next' = 'book', back?: Back, from?: number) {
    const gen = ++openGen.current;
    const owner = marksOwner || (preview ? '' : back?.owner ?? '');
    setPartError(null);
    setOpening(`book:${c.id}`);
    // The reader names it as the page does (#concert-book): "Winter Concert: all my music".
    const title = `${c.title || (c.type === 'Concert' ? 'Concert' : c.type || 'Concert')}: ${bookWords({ scores: conducted.has(c.id) }).name.toLowerCase()}`;
    if (!preview) recordActivity('part.open', `${title} · ${thisDevice()}`);
    let unkept = false;
    try {
      const [{ PDFDocument }, { addTacetPage }] = await Promise.all([import('pdf-lib'), import('./tacetPage')]);
      const book = await PDFDocument.create();
      // Which part each page of the book is, so marks made here and in the
      // single part are the same marks. A TACET page is one page of no part.
      const inBook: { path?: string; sha256?: string; pages: number; part?: string; piece?: string }[] = [];
      // The page each entry starts on, counted from 1.
      const starts: number[] = [];
      for (const entry of parts) {
        starts.push(book.getPageCount() + 1);
        if ('tacet' in entry) { await addTacetPage(book, entry.pieceTitle, entry.composer); inBook.push({ pages: 1, piece: entry.pieceTitle }); continue; }
        const { part, pieceTitle } = entry;
        if (blockedParts.has(part.path)) throw new PartRefused(`${pieceTitle}, ${part.label}: ${HIRE_BLOCKED}`);
        const kept = uid ? await getPart(uid, part.path).catch(() => undefined) : undefined;
        if (keptBlocked(kept)) throw new PartRefused(`${pieceTitle}, ${part.label}: ${HIRE_BLOCKED}`);
        let bytes = kept && !isUpdated(kept, part.sha256) ? kept.bytes : undefined;
        if (!bytes) {
          try {
            bytes = await download(part.path, part.label, pieceTitle, !!kept);
            if (uid) await putPart(uid, { path: part.path, label: part.label, pieceTitle, bytes, rights: rightsByPath.get(part.path) }).catch(() => { unkept = true; });
          } catch (err) {
            if (err instanceof PartRefused) throw new PartRefused(`${pieceTitle}, ${part.label}: ${err.message}`);
            bytes = kept?.bytes;
            if (!bytes) throw err;
          }
        }
        const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
        (await book.copyPages(src, src.getPageIndices())).forEach(pg => book.addPage(pg));
        if (READS) inBook.push({ path: part.path, sha256: bytes === kept?.bytes ? kept.sha256 : await sha256Hex(bytes), pages: src.getPageCount(), part: partWords(pieceTitle, part.label), piece: pieceTitle });
      }
      refreshSaved();
      const marks = READS && owner ? { ownerId: owner, parts: bookSpans(inBook) } : undefined;
      // The note names every page of the book, so it can be built again from this device alone.
      const entries = parts.map(e => ('part' in e ? { part: { path: e.part.path, label: e.part.label }, pieceTitle: e.pieceTitle } : { tacet: true as const, pieceTitle: e.pieceTitle, composer: e.composer }));
      show(gen, { bytes: await book.save(), title, fileName: partFileName(c.title || 'Concert', bookWords({ scores: conducted.has(c.id) }).name), note: unkept ? NOT_KEPT : undefined, opener, marks, pieces: pieceStarts(inBook),
        place: { kind, call: { id: c.id, title: c.title, type: c.type }, entries }, startPage: back?.page ?? (from === undefined ? undefined : starts[from]) });
    } catch (err) {
      setPartError({ text: err instanceof PartUnavailable ? err.message : BOOK_NO_SIGNAL, at });
    } finally {
      setOpening('');
      setProgress(undefined);
    }
  }

  /** `quick`: a saved copy is there to fall back on, so stalled wifi gives up
   *  after 8 seconds and opens it instead of sitting on "Opening…". */
  async function download(path: string, label: string, pieceTitle: string, quick = false, onProgress: (done?: number) => void = setProgress): Promise<Uint8Array> {
    if (preview && storage) return new Uint8Array(await (await getBlob(storageRef(storage, path))).arrayBuffer());
    const url = endpoint('memberPart');
    const user = auth?.currentUser;
    if (!preview && url && user) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
        signal: quick && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(8000) : undefined,
      });
      // The Hub answered: its own words, never "check your internet". A 4xx
      // refuses; a 5xx still lets a kept copy open (partAnswerError).
      if (!res.ok) throw partAnswerError(res.status, await res.json().catch(() => null));
      return readPart(res, onProgress);
    }
    if (import.meta.env.VITE_FIXTURES) {
      // The fixture's sample stands in for Storage, so it needs "the network" too.
      if (!navigator.onLine) throw new Error('offline');
      const { fixturePartPdf } = await import('../hooks/fixturePartPdf');
      return fixturePartPdf(label, pieceTitle);
    }
    throw new Error('no storage');
  }

  async function openPart(part: { path: string; label: string; sha256?: string }, pieceTitle: string, at: Where, opener?: HTMLElement, back?: Back, set?: OnSet) {
    const gen = ++openGen.current;
    const owner = marksOwner || (preview ? '' : back?.owner ?? '');
    const place = { kind: 'part' as const, path: part.path, label: part.label, pieceTitle };
    const startPage = back?.page;
    if (blockedParts.has(part.path)) { setPartError({ text: HIRE_BLOCKED, at }); return; }
    setPartError(null);
    setOpening(part.path);
    // The part's name first in the reader, so a phone never cuts it off.
    const title = `${part.label}, ${pieceTitle}`;
    const fileName = partFileName(pieceTitle, part.label);
    // With the device and browser (#part-open-device): when a part will not open for someone, the office can see on what.
    if (!preview) recordActivity('part.open', `${pieceTitle}: ${part.label} · ${thisDevice()}`);
    // The sha256 is the open copy's own, so marks made on a replaced copy are told apart.
    const marksOn = (sha256: string): ReaderMarks | undefined => (READS && owner ? { ownerId: owner, parts: wholePart(part.path, sha256, partWords(pieceTitle, part.label)) } : undefined);
    try {
      const kept = uid ? await getPart(uid, part.path).catch(() => undefined) : undefined;
      if (keptBlocked(kept)) { if (uid) await deletePart(uid, part.path).catch(() => {}); refreshSaved(); setPartError({ text: HIRE_BLOCKED, at }); return; }
      if (kept && !isUpdated(kept, part.sha256)) { show(gen, { bytes: kept.bytes, title, fileName, opener, marks: marksOn(kept.sha256), place, startPage, set }); return; }
      try {
        const bytes = await download(part.path, part.label, pieceTitle, !!kept);
        // A full or private-mode disk still lets them read it now, and says so.
        let unkept = false;
        if (uid) await putPart(uid, { path: part.path, label: part.label, pieceTitle, bytes, rights: rightsByPath.get(part.path) }).catch(() => { unkept = true; });
        refreshSaved();
        show(gen, { bytes, title, fileName, note: unkept ? NOT_KEPT : undefined, opener, marks: marksOn(await sha256Hex(bytes)), place, startPage, set });
      } catch (err) {
        if (err instanceof PartRefused) setPartError({ text: err.message, at });
        else if (kept) {
          const note = err instanceof PartUnavailable
            ? 'Your saved copy. A newer one is up, but the Hub could not send it just now.'
            : 'Your saved copy. A newer one is up. Open it again with internet.';
          show(gen, { bytes: kept.bytes, title, fileName, note, opener, marks: marksOn(kept.sha256), place, startPage, set });
        } else setPartError({ text: err instanceof PartUnavailable ? err.message : PART_NO_SIGNAL, at });
      }
    } finally {
      setOpening('');
      setProgress(undefined);
    }
  }

  /** A score to study (#study-scores): asked of the Hub at every open and
   *  shown view only. Never kept on this device (no putPart), never noted for
   *  a resume, never handed over, so it ends with the player's call. */
  async function openScore(part: { path: string; label: string }, pieceTitle: string, at: Where, opener?: HTMLElement) {
    const gen = ++openGen.current;
    if (blockedParts.has(part.path)) { setPartError({ text: HIRE_BLOCKED, at }); return; }
    setPartError(null);
    setOpening(part.path);
    if (!preview) recordActivity('part.open', `${pieceTitle}: ${part.label} (view only) · ${thisDevice()}`);
    try {
      const bytes = await download(part.path, part.label, pieceTitle);
      show(gen, { bytes, title: `${part.label}, ${pieceTitle}`, fileName: partFileName(pieceTitle, part.label), opener, place: { kind: 'part', path: part.path, label: part.label, pieceTitle }, viewOnly: true });
    } catch (err) {
      setPartError({ text: err instanceof PartUnavailable ? err.message : PART_NO_SIGNAL, at });
    } finally {
      setOpening('');
      setProgress(undefined);
    }
  }

  // Back where the player was (#reader-resume): the system closed the Hub
  // with the reader open (partStore's note is still there), so the launch
  // opens the same part or book at the same page. Once a launch, and at
  // once: it waits for nothing from the Hub, because a hall may have no
  // internet and a concert runs past its listed end (the page then lists no
  // parts). The stored copies open as they are; a part this device does not
  // hold is asked for as usual, and the Hub still decides whose it is.
  // The note is dropped first and written again by the reader as it opens,
  // so a part that will not open is not tried again at every launch.
  const resumed = useRef(false);
  const resume = useEffectEvent(() => {
    const was = openPlace(uid);
    if (!was) return;
    forgetOpen();
    const back = { page: was.page, owner: was.owner };
    if (was.what.kind === 'part') void openPart({ path: was.what.path, label: was.what.label }, was.what.pieceTitle, 'top', undefined, back);
    else void openBook(was.what.call, was.what.entries, 'top', undefined, was.what.kind, back);
  });
  useEffect(() => {
    // Off (#reader-addon), a part is a file to save: nothing to reopen at launch.
    if (!READS || !uid || preview || resumed.current) return;
    resumed.current = true;
    resume();
  }, [uid, preview]);

  // "I accept" (#contract-accept): one tap opens the confirm step, the second
  // signs. The page sends the terms it showed (termsSeen); the function
  // refuses with 409 if the office changed them since, and the page reloads.
  const [confirming, setConfirming] = useState('');
  const [accepting, setAccepting] = useState('');
  const [acceptNote, setAcceptNote] = useState<{ id: string; text: string } | null>(null);

  // A contract's two folds (its calls, its agreement), opened by a tap on the
  // card's heading or on their own lines (#contract-tap). Absent: open while
  // it waits for the player's signature, folded otherwise.
  const [folds, setFolds] = useState<Record<string, { calls?: boolean; terms?: boolean }>>({});
  const setFold = (id: string, fold: { calls?: boolean; terms?: boolean }) => setFolds(f => ({ ...f, [id]: { ...f[id], ...fold } }));
  function tapContract(c: Contract, tap: ReturnType<typeof contractTap>, from: HTMLElement) {
    if (tap === 'none') return;
    setFold(c.id, tap === 'accept' ? { terms: true } : { calls: tap === 'open', terms: tap === 'open' });
    if (tap === 'close') return;
    // Once open: to "I accept" (focused, never pressed), else the card itself.
    requestAnimationFrame(() => {
      const yes = tap === 'accept' ? document.getElementById(`m-accept-${c.id}`) : null;
      if (yes) { yes.scrollIntoView({ block: 'center' }); yes.focus({ preventScroll: true }); }
      else from.closest('.dir-member-contract')?.scrollIntoView({ block: 'start' });
    });
  }

  // "Either party may print a copy from the Hub" (the agreement, section 12):
  // the staff sheet's own printed page (ContractPrintSheet), drawn from this
  // projected contract only, in an off-screen host per contract.
  const printHosts = useRef(new Map<string, HTMLDivElement>());
  function printContract(c: Contract) {
    const el = printHosts.current.get(c.id);
    // The pop-up copies the app's styles, dark page and all: the sheet is paper.
    if (el) printViaPopup(`${ORG.brandName} contract, ${firstLast(c.personnelName)}`, `<style>body{background:#fff;color:#111}</style>${el.outerHTML}`);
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
  async function leave() {
    if (preview) { signOut(); return; } // back to the Admin Panel; nothing to clear
    if (leaving.current) return; // one question at a time, however often Sign out is tapped while it is coming
    leaving.current = true;
    try {
      // Pictures on marks not yet in the Hub (#reader-pictures) are tried once more, and any still waiting are named.
      const waiting = READS ? await import('./markImages').then(m => m.picturesWaiting()).catch(() => 0) : 0;
      if (!window.confirm(signOutQuestion(saved.length, waiting))) return;
      signOut();
    } finally { leaving.current = false; }
  }

  const keptByPath = new Map(saved.map(p => [p.path, p]));
  const livePaths = new Set(myParts.flatMap(x => x.parts.map(p => p.path)));
  const savedOnly = saved.filter(p => !livePaths.has(p.path));
  // A kept part no piece lists any more (re-posted under a new name, or
  // withdrawn): marked, and the player can remove it.
  const postedPaths = new Set(pieces.flatMap(p => (p.memberParts ?? []).map(m => m.path)));
  async function removeSaved(p: StoredPart) {
    if (!uid || !window.confirm(`Remove ${p.label}, ${p.pieceTitle}, from this device?`)) return;
    await deletePart(uid, p.path).catch(() => {});
    refreshSaved();
  }
  // Parts come ahead (#parts-ahead): once the page knows my parts, each one
  // this device does not hold, or holds an older copy of, is fetched quietly,
  // one at a time, so reading never waits on the hall's wifi. The bytes go
  // where an opened part's go: IndexedDB only (partStore). A failure stops
  // the run without a word; the next visit, or opening the part, tries again.
  const wanted = myParts.flatMap(x => x.parts.map(part => ({ path: part.path, label: part.label, sha256: part.sha256, pieceTitle: x.piece.title })))
    .filter(part => { const k = keptByPath.get(part.path); return !blockedParts.has(part.path) && (!k || isUpdated(k, part.sha256)); });
  const wantedKey = wanted.map(part => `${part.path}|${part.sha256 ?? ''}`).join('\n');
  // It runs only while this page is open and in front (a phone stops it
  // otherwise), so the page says how far it has got.
  const [storing, setStoring] = useState<{ done: number; total: number } | null>(null);
  const [aheadRound, setAheadRound] = useState(0);
  const fetchAhead = useEffectEvent(async (on: () => boolean, say: (at: { done: number; total: number } | null) => void) => {
    try {
      for (const [i, part] of wanted.entries()) {
        // A download the player asked for is running: this quiet one stands down.
        if (!on() || !navigator.onLine || asked.current) return;
        say({ done: i, total: wanted.length });
        const bytes = await download(part.path, part.label, part.pieceTitle, false, () => {});
        await putPart(uid, { path: part.path, label: part.label, pieceTitle: part.pieceTitle, bytes, rights: rightsByPath.get(part.path) });
      }
    } catch { /* the next visit, or opening the part, tries again */ } finally {
      if (on()) { say(null); refreshSaved(); }
    }
  });
  useEffect(() => {
    // Not in the Musician view, and not where the player asked the browser to spare data.
    if (!uid || preview || !listed || !wantedKey || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    let on = true;
    void fetchAhead(() => on, setStoring);
    // A run that is cut short says so too, or its count would stay on the page.
    return () => { on = false; setStoring(null); };
  }, [uid, preview, listed, wantedKey, aheadRound]);
  // "Download for this concert" (#concert-download): the player asks, and the
  // page fetches that concert's parts one at a time while they watch, then
  // reads their marks on them once. It says what stopped it; tapping again
  // carries on. The tick is never this run's word: it is the checked list's
  // (listCheckedParts reads the stored bytes back against their sha256).
  type ConcertPart = { path: string; label: string; sha256?: string; pieceTitle: string };
  const [fetching, setFetching] = useState<{ id: string; done: number; total: number } | null>(null);
  const [fetchNote, setFetchNote] = useState<{ id: string; text: string } | null>(null);
  const asked = useRef(false);
  const missingOf = (parts: ConcertPart[], kept: Map<string, StoredPart>) => parts.filter(p => { const k = kept.get(p.path); return !k || isUpdated(k, p.sha256); });
  async function downloadConcert(id: string, parts: ConcertPart[]) {
    setFetchNote(null);
    asked.current = true;
    setFetching({ id, done: 0, total: missingOf(parts, keptByPath).length });
    let done = 0;
    try {
      // What is missing NOW: the quiet run may have stored some since the page last listed them.
      const todo = missingOf(parts, new Map((await listCheckedParts(uid)).map(k => [k.path, k])));
      for (const p of todo) {
        setFetching({ id, done, total: todo.length });
        let bytes: Uint8Array;
        try { bytes = await download(p.path, p.label, p.pieceTitle, false, () => {}); } catch (err) {
          throw new Error(err instanceof PartUnavailable ? `${p.pieceTitle}, ${p.label}: ${err.message}` : downloadStopped(todo.length - done), { cause: err });
        }
        await putPart(uid, { path: p.path, label: p.label, pieceTitle: p.pieceTitle, bytes, rights: rightsByPath.get(p.path) }).catch(() => { throw new Error(DOWNLOAD_NOT_KEPT); });
        done++;
      }
      const kept = await listCheckedParts(uid);
      setSaved(kept);
      setListed(true);
      const unchecked = missingOf(todo, new Map(kept.map(k => [k.path, k]))).length;
      if (unchecked) setFetchNote({ id, text: downloadUnchecked(unchecked) });
      // The marks too, where this browser keeps the Hub's offline copy. Best effort and not waited for: the parts are what the tick is about.
      if (READS && marksOwner) void import('./markStore').then(({ primeMarks }) => Promise.all(parts.map(async p => primeMarks(marksOwner, await markKey(p.path))))).catch(() => {});
    } catch (err) {
      setFetchNote({ id, text: (err as Error).message });
      refreshSaved();
    } finally {
      asked.current = false;
      setFetching(null);
      // The quiet run stood down for this one: it takes up whatever is still missing.
      setAheadRound(n => n + 1);
    }
  }
  const [homeFirst] = useState(homeScreenFirst);

  // Concert night (Grant, 2026-12-11): the Next call card turns to the stage,
  // with tonight's part book and two quiet facts, each shown only when true.
  const stage = tonight?.type === 'Concert' ? tonight : undefined;
  const stageBook = stage ? books.find(b => b.concert.id === stage.id) : undefined;
  // Stage check, cut to what the Hub can know (#stage-check): the parts fact
  // below stands on checked bytes, and on concert day this page itself keeps
  // the screen awake and says whether it is. Asked again each time the Hub
  // comes back to the front: the system drops the lock when it leaves.
  const staged = !!stage && !preview;
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    if (!staged || !('wakeLock' in navigator)) return;
    let gone = false;
    let lock: WakeLockSentinel | undefined;
    const take = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then(l => {
        if (gone) { void l.release(); return; }
        lock = l;
        setAwake(true);
        l.addEventListener('release', () => { if (!gone && lock === l) setAwake(false); });
      }).catch(() => { if (!gone) setAwake(false); });
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => { gone = true; document.removeEventListener('visibilitychange', take); void lock?.release().catch(() => {}); };
  }, [staged]);
  // What the Hub cannot check (Do Not Disturb, Auto-Lock, the battery) is said once.
  const [guided, setGuided] = useState(() => { try { return localStorage.getItem(STAGE_GUIDE_KEY) === '1'; } catch { return false; } });
  const stageFacts = stage ? readyFacts(
    contracts.filter(c => calledIds([c], stage, events).has(personnelId)),
    concertPieces(pieces, stage).map(p => ({
      tacet: p.tacet,
      posted: !!p.memberParts?.some(m => m.role === 'part'),
      saved: playing(partsOn(p, [stage])).map(x => { const k = keptByPath.get(x.path); return !!k && !isUpdated(k, x.sha256); }),
    })),
  ) : [];
  const chip: React.CSSProperties = { fontSize: 'var(--m-13)', fontWeight: 800, padding: '1px 6px', borderRadius: 999, marginLeft: 6 };
  const quietChip: React.CSSProperties = { ...chip, border: '1px solid var(--dir-border)', color: 'var(--dir-text-muted)' };
  const muted: React.CSSProperties = { fontSize: 'var(--m-15)', color: 'var(--dir-text-muted)' };
  const systemDark = useSystemDark();
  const name = person?.preferredName || (person?.name ? firstLast(person.name) : preview ? '' : user.displayName ?? '');
  // Shared layers (#reader-layers): a section's principal on a called concert, or the
  // concertmaster on a string book, writes the Section layer of the parts that are open.
  // The page only offers it; the Hub checks the seat again at every Send (grantSection).
  const openMarks = READS ? reading?.marks : undefined;
  const layerName = person?.name ? firstLast(person.name) : name;
  // One part's seat, by ONE test wherever the part opens: by itself, in a book (below), or from My library, whose reader is the library's own.
  const sectionLayer = useCallback((path: string): LayerSeat | undefined => {
    const piece = pieces.find(p => p.memberParts?.some(m => m.path === path));
    return view && personnelId && libraryOwner === personnelId && piece && sectionWriterUntil(view, piece, calls, path) !== null
      ? { kind: 's', by: personnelId, name: layerName, grant: grantSection } : undefined;
  }, [pieces, view, personnelId, libraryOwner, calls, layerName]);
  // Part by part: a book holds a seat on exactly the parts this player may write, and none on the rest (the principal
  // flute's concert book: the flute part, not the piccolo part they also fill). The paths as text first: `calls` and
  // `view` change by the minute, and a new marks object makes the reader listen afresh.
  const ledPaths = useMemo(() => (openMarks && openMarks.ownerId === personnelId
    ? openMarks.parts.map(s => s.path).filter(path => !!sectionLayer(path)).join('\n') : ''), [openMarks, personnelId, sectionLayer]);
  const readerMarks = useMemo((): (ReaderMarks & { handed?: (path: string) => Promise<boolean> }) | undefined => {
    if (!openMarks) return openMarks;
    const led = new Set(ledPaths ? ledPaths.split('\n') : []);
    const seat: LayerSeat = { kind: 's', by: personnelId, name: layerName, grant: grantSection };
    return {
      ...openMarks,
      ...(openMarks.ownerId === personnelId ? { handed: handedPart } : {}),
      ...(led.size ? { layerFor: (path: string) => (led.has(path) ? seat : undefined) } : {}),
      // Player view: the office member's own seat, as in the Music Library (#one-destination).
      ...(preview && staff?.seat ? { layer: staff.seat } : {}),
    };
  }, [openMarks, ledPaths, personnelId, layerName, preview, staff?.seat]);
  /** The score beside the part on the page (#one-destination): any part of a piece with a study score, from any door.
   *  Asked of the Hub each time it shows, never kept, as the score's own button (openScore). */
  const scoreFor = (path: string): ScoreDoor | undefined => {
    const s = scoreByPart.get(path);
    if (!s || blockedParts.has(s.score.path)) return undefined;
    return {
      path: s.score.path, label: s.score.label,
      load: () => {
        if (!preview) recordActivity('part.open', `${s.pieceTitle}: ${s.score.label} beside the part (view only) · ${thisDevice()}`);
        return download(s.score.path, s.score.label, s.pieceTitle, false, () => {});
      },
    };
  };
  // The player's requests (#member-requests): the Requests section lists them,
  // and each call shows its own time off (#time-off-mark).
  const mine = useMyRequests(personnelId, person?.name ?? name);
  const [askFor, setAskFor] = useState<{ eventId: string; at: number } | null>(null);
  /** On a call: "Time off approved" (the office approved the player's own
   *  request), "Excused" (the roll's mark alone), "Asked for time off", or the
   *  button that opens the request on it. The first and last take the player
   *  to their request under Requests (#request-rows); "Excused" has none. */
  const timeOffBit = (e: CalendarEvent) => {
    const state = timeOffOn(e.id, mine.requests, view?.excused);
    if (state) {
      const pill = <span className={`dir-contract-pill ${state === 'asked' ? 'Sent' : 'Signed'}`}>{TIME_OFF_WORDS[state]}</span>;
      const req = timeOffRequestId(e.id, mine.requests, view?.excused);
      return req ? (
        <button type="button" className="dir-member-timeoff-open" onClick={() => showRow(requestRowId(req))}>
          {pill}<span className="dir-sr"> See your request</span><ChevronRight size={18} aria-hidden />
        </button>
      ) : pill;
    }
    return !preview && offersTimeOff(e, today)
      ? <button type="button" className="dir-tool-btn dir-member-timeoff-btn" onClick={() => setAskFor({ eventId: e.id, at: Date.now() })}>Ask for time off</button>
      : null;
  };
  /** A part request (#request-rows): its one part opens; a piece with several, or none, shows its row in My parts. */
  function openRequest(to: RequestOpens & { to: 'part' | 'piece' }, el: HTMLElement) {
    const row = myParts.find(x => x.piece.id === to.pieceId);
    if (to.to === 'part' && row?.parts.length === 1) { void openPart(row.parts[0], row.piece.title, 'requests', el); return; }
    showRow(pieceRowId(to.pieceId));
  }
  /** Take the player to one row (a piece in My parts, a request): in view, and focused, so it is outlined. */
  function showRow(id: string) {
    const at = document.getElementById(id);
    if (!at) return;
    // A piece row is folded (My parts): open it, so its parts show.
    at.querySelector('details')?.setAttribute('open', '');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    at.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
    at.setAttribute('tabindex', '-1'); // keyboard and screen readers carry on from the row
    at.focus({ preventScroll: true });
  }
  // The office's posts (#office-posts): for everyone, or an orchestra this
  // player is in, as the public site shows them (visibleAnnouncements).
  // Two, then the rest one tap away. Once the calls are known, so an
  // orchestra's post does not pop in under the first two.
  const { announcements } = useAnnouncements();
  const posts = useMemo(() => (callsReady
    ? visibleAnnouncements(announcements, today, playerEnsembleIds(person, contracts, calls), tick)
    : []), [callsReady, announcements, today, person, contracts, calls, tick]);
  const [allPosts, setAllPosts] = useState(false);
  const zone = zoneName(ORG.timezone);
  // A contract waiting for "I accept" is the last section: the top says so.
  const toSign = contracts.some(c => c.status === 'Sent' && !!c.termsText?.trim());
  // The Home Screen steps sit under the Next call card; once hidden, the
  // footer brings them back.
  const [coachHidden, setCoachHidden] = useState(coachDismissed);
  function showCoach() {
    setCoachDismissed(false);
    setCoachHidden(false);
    requestAnimationFrame(() => document.getElementById('m-install')?.scrollIntoView({ block: 'center' }));
  }
  // The welcome and "Show me around", the first time this device opens the page (#tech-averse); Help brings the tour back.
  const [welcome] = useState(() => { try { return !preview && !localStorage.getItem(WELCOMED_KEY); } catch { return false; } });
  useEffect(() => { if (welcome && view) try { localStorage.setItem(WELCOMED_KEY, '1'); } catch { /* private mode */ } }, [welcome, view]);
  const tour = usePlayerTour(welcome, name ? firstName(name) : '');
  const base = import.meta.env.BASE_URL;
  // Share (#share-player): only a page any player opens. Never a part, contract or pay.
  const shareUrl = (path: string) => `${window.location.origin}${base.replace(/\/$/, '')}${path}`;
  // Each part's Saved / Updated / Assigned chips, wherever its button is.
  // What belongs to a part, said in the small line under its name (.dir-line-meta): plain words with a dot
  // between, never a row of pills (Grant, 2026-12-19). "Updated" alone keeps its mark: it asks for a tap.
  const partChips = (part: { path: string; label: string; sha256?: string; assigned: boolean; bowing: boolean }, usual: boolean) => {
    const kept = keptByPath.get(part.path);
    return (
      <>
        {part.assigned && <span className="dir-line-tag">Assigned for this concert</span>}
        {/* A book to mark, not to play: the concertmaster's string books, and a principal's other books of the section they lead. */}
        {part.bowing && <span className="dir-line-tag">{isStringBook(part) ? 'For bowing' : 'For your section'}</span>}
        {usual && <span className="dir-line-tag">Your usual part</span>}
        {isUpdated(kept, part.sha256) ? <span style={{ ...chip, marginLeft: 0, background: 'var(--member-warn)', color: 'var(--member-warn-ink)' }}>Updated</span>
          : kept ? <span className="dir-line-tag" title="Stored and checked on this device: it opens with no internet"><Check size={11} aria-hidden /> On this device</span> : null}
      </>
    );
  };
  // What a whole book holds before it opens (#concert-book): each part, and whether this device keeps a current copy.
  const keptState = (p: { path: string; sha256?: string }) => {
    const k = keptByPath.get(p.path);
    return !k ? 'missing' as const : isUpdated(k, p.sha256) ? 'updated' as const : 'saved' as const;
  };
  const rowsOf = (entries: BookEntry<{ path: string; label: string; sha256?: string }>[]) => bookRows(entries, keptState);
  /** The button, its count while it runs, what stopped it, and (`tick`) the fact once every part is stored and checked. */
  const concertDownload = (c: CalendarEvent, entries: BookEntry<{ path: string; label: string; sha256?: string }>[], tick: boolean) => {
    if (!uid || preview || !listed) return null;
    const parts = entries.flatMap(e => ('part' in e ? [{ ...e.part, pieceTitle: e.pieceTitle }] : []));
    if (!parts.length) return null;
    const missing = missingOf(parts, keptByPath).length;
    const run = fetching?.id === c.id ? fetching : null;
    const note = fetchNote?.id === c.id ? fetchNote.text : '';
    if (!missing && !run && !note && !tick) return null;
    return (
      <div className="dir-member-concert-dl">
        {run ? <p role="status" style={muted}>Downloading part {run.done + 1} of {run.total}. Keep the Hub open and in front.</p>
          : missing ? (
            <button type="button" className="dir-tool-btn" disabled={!!fetching} onClick={() => { void downloadConcert(c.id, parts); }}>
              <FileDown size={16} aria-hidden /> {c.type === 'Concert' ? 'Download for this concert' : 'Download these parts'}
            </button>
          ) : tick ? <span style={{ ...quietChip, marginLeft: 0 }} title="Stored and checked on this device: they open with no internet"><Check size={11} aria-hidden /> {parts.length === 1 ? 'Your part is' : `All ${parts.length} parts are`} on this device</span> : null}
        {note && <p role="alert" className="dir-member-error" style={{ marginTop: 8 }}>{note}</p>}
        {missing > 0 && !run && homeFirst && (
          <p style={{ ...muted, marginTop: 6 }}>
            On an iPhone or iPad, put the Hub on your Home Screen first and download there: parts stored in a Safari tab do not come along.{' '}
            {!coachHidden && <button type="button" className="dir-link-btn" onClick={showCoach}>Show me how</button>}
          </p>
        )}
      </div>
    );
  };
  // A rehearsal's own order as a book (#concert-book), under the book of the concert it leads up to:
  // named for its call, so three buttons never all say "Open all my music".
  const orderButton = ({ call, parts }: (typeof orders)[number]) => (
    <Fragment key={call.id}>
      <BookButton className="dir-member-order-book" words={{ ...bookWords({ scores: conducted.has(call.id), rehearsal: true }), open: `${call.title || call.type || 'Rehearsal'}, ${shortDay(call.date)}` }}
        rows={rowsOf(parts)} busy={opening === `book:${call.id}`}
        onOpen={el => { void openBook(call, parts, 'list', el, 'next'); }} />
      {concertDownload(call, parts, false)}
    </Fragment>
  );
  /** A concert's whole program for the reader's Setlist (#reader-setlist), so a part opened from it can go to the next
   *  piece's part without closing: each piece's first part of theirs (pieceState's answer when there is none). */
  const setOf = (concertId: string | undefined, at: Where): OnSet | undefined => {
    const c = concertId ? events.find(e => e.id === concertId) : undefined;
    const list = c ? concertPieces(pieces, c) : [];
    if (list.length < 2 || !c) return undefined;
    return {
      at,
      rows: list.map(p => {
        const mine = playing(partsOn(p, [c]));
        const state = pieceState(p, mine.length);
        return { title: p.title, by: p.composer, mark: p.tacet ? 'Tacet' : state === 'parts' ? undefined : PIECE_MARK[state], part: mine[0], paths: mine.map(x => x.path) };
      }),
    };
  };
  /** One piece in My parts: its name, and what is mine on it (pieceState's answer, never "tacet"), folded until tapped.
   *  Open: my part(s), the score to study, a book I bow or mark, and its notes for players. */
  const pieceRow = (piece: RepertoirePiece, parts: ReturnType<typeof partsOn>, scores: { path: string; label: string }[], id?: string, concertId?: string, at: Where = 'list') => {
    // A part change on this piece: the player's other part is the usual one.
    const changed = parts.some(x => x.assigned);
    // Books they only bow are not a part of theirs (#concertmaster).
    const mine = playing(parts);
    const state = pieceState(piece, mine.length);
    // Saved on the phone: only the checked list's word (listCheckedParts), never a download run's.
    const kept = mine.map(keptState);
    return (
      <li key={piece.id} id={id} className="dir-member-piece">
        <details>
          <summary>
            <span className="dir-line-text">
              <span className="dir-line-name">{piece.title}</span>
              {piece.composer && <span className="dir-member-piece-by">{piece.composer}</span>}
              <span className="dir-line-meta">
                {state !== 'parts' ? <span className="dir-line-tag">{PIECE_MARK[state]}</span>
                  : kept.includes('updated') ? <span style={{ ...chip, marginLeft: 0, background: 'var(--member-warn)', color: 'var(--member-warn-ink)' }}>Updated</span>
                  : kept.every(k => k === 'saved') ? <span className="dir-line-tag" title="Stored and checked on this device: it opens with no internet"><Check size={11} aria-hidden /> On this device</span> : null}
              </span>
            </span>
            <ChevronRight className="dir-member-piece-go" aria-hidden />
          </summary>
          <div className="dir-member-piece-body">
            {state === 'unposted' && <p className="dir-member-piece-state">{PIECE_WORDS.unposted}</p>}
            {state === 'notYours' && (
              <p className="dir-member-piece-state">
                {PIECE_WORDS.notYours} If you play it, ask the office in <a href="#m-office" onClick={e => jump(e, 'm-office')}>Messages</a>.
              </p>
            )}
            {/* The piece's parts are a list, one row each (Grant, 2026-12-19), never a pile of buttons. */}
            {(parts.length > 0 || scores.length > 0) && <ul className="dir-line-list">
              {parts.map((part, i) => (
                <Fragment key={part.path}>
                  {part.also && part.also !== parts[i - 1]?.also && <li className="dir-line-head">Also on {part.also}</li>}
                  <li>
                    <button className="dir-line-item" onClick={e => { void openPart(part, piece.title, at, e.currentTarget, undefined, setOf(concertId, at)); }} disabled={opening === part.path}>
                      <FileMusic aria-hidden />
                      <span className="dir-line-text">
                        <span className="dir-line-name">{opening === part.path ? openingLabel(progress) : part.label}</span>
                        <span className="dir-line-meta">{part.chair && <span className="dir-member-chair">You play {part.chair}</span>}{partChips(part, changed && !part.assigned && !part.bowing && !part.also)}</span>
                      </span>
                      <ChevronRight className="dir-line-go" aria-hidden />
                    </button>
                  </li>
                </Fragment>
              ))}
              {/* The score, to read here only (#study-scores): never saved, printed or shared. */}
              {scores.map(score => (
                <li key={score.path}>
                  <button className="dir-line-item" onClick={e => { void openScore(score, piece.title, at, e.currentTarget); }} disabled={opening === score.path}>
                    <BookOpen aria-hidden />
                    <span className="dir-line-text">
                      <span className="dir-line-name">{opening === score.path ? openingLabel(progress) : score.label}</span>
                      <span className="dir-line-meta">View only</span>
                    </span>
                    <ChevronRight className="dir-line-go" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>}
            {/* A principal chooses who plays each chair of their section here (#principal-assign): this concert's desk in its card. */}
            <SectionChairs piece={piece} desks={desksFor(piece).filter(d => !concertId || d.eventId === concertId)} when={deskWhen} onSave={assignChair} />
            {/* Nothing under the parts but what a player plays from (Grant, 2026-12-19: "No one needs to know any of that
                stuff"): no piece notes and no Share here. The notes stay on the piece's public page. */}
          </div>
        </details>
      </li>
    );
  };
  // The Next call card's music (Grant, 2026-12-19: "Fold the Next call card's parts into one list too"): under its
  // book button, the call's pieces in its order, drawn by My parts' own rows. The call is tonight's concert on the
  // stage card, else the call the card's button opens (a rehearsal with no program opens the next concert's).
  const cardCall = stage ?? openNext?.call ?? next;
  const cardList = cardCall ? concertPieces(pieces, cardCall).filter(p => !p.tacet) : [];
  const cardPieces = partsReady && cardCall && cardList.length > 0 ? (
    <ol className="dir-member-pieces dir-member-card-pieces" role="list" aria-label={`${cardCall.title || 'This call'}, in ${cardCall.type === 'Concert' ? 'concert' : 'rehearsal'} order`}>
      {cardList.map(p => {
        // A concert's own parts (a part change governs its concert); a rehearsal shows what its book holds, My parts' answer across the calls (openNext).
        const row = cardCall.type === 'Concert' ? null : myParts.find(x => x.piece.id === p.id);
        return pieceRow(p, row ? row.parts : cardCall.type === 'Concert' ? partsOn(p, [cardCall]) : [], row ? row.scores : cardCall.type === 'Concert' ? studyScores(p, [cardCall]) : [], undefined, cardCall.type === 'Concert' ? cardCall.id : undefined, 'top');
      })}
    </ol>
  ) : null;
  // The parts a setlist in My library may hold: the player's own, fetched the guarded way (memberPart).
  const setlistParts = useMemo(() => myParts.flatMap(x => x.parts.map(p => ({ path: p.path, label: p.label, piece: x.piece.title, sha256: p.sha256, rights: rightsByPath.get(p.path) }))), [myParts, rightsByPath]);
  const fetchSetlistPart = (p: { path: string; label: string; piece: string }) => download(p.path, p.label, p.piece, false, () => {});
  const errorLine = (at: Where) => partError?.at === at
    ? <p role="alert" className="dir-member-error" style={{ marginTop: 8 }}>{partError.text}</p> : null;

  // The menu (Grant, 2026-12-04: "a menu that shows up on the left that would
  // scroll to that area on the page"): one entry per section on the page, in
  // the page's order, each on exactly when its section shows. Until memberHome
  // answers, or fails (menuReady), the strip keeps its height with its entries
  // hidden (aria-busy, member.css), so it does not grow under the thumb as the
  // first details land. memberHome is the one gate: a listener that never
  // answers must not hide the menu.
  // `group` is the page's group the section sits in (#player-groups): none for
  // the call at the top, then Music, Office, Contract and pay, This phone.
  const sections = [
    { id: 'm-next', label: 'Next call', Icon: CalendarClock, on: true, group: '' },
    { id: 'm-calls', label: 'Coming up', Icon: CalendarDays, on: after.length > 0, group: '' },
    { id: 'm-parts', label: 'My parts', Icon: Music, on: true, group: 'Music' },
    { id: 'm-library', label: 'My library', Icon: LibraryIcon, on: LIBRARY_SHOWN && !!libraryOwner, group: 'Music' },
    { id: 'm-news', label: 'From the office', Icon: Megaphone, on: posts.length > 0, group: 'Office' },
    // As their sections: Messages shows in Musician view too (a note there).
    { id: 'm-office', label: 'Messages', Icon: MessageCircle, on: !!preview || (!!view && !!personnelId), group: 'Office' },
    { id: 'm-requests', label: 'Requests', Icon: Inbox, on: !!view && !!personnelId, group: 'Office' },
    { id: 'm-forms', label: 'Forms', Icon: ClipboardList, on: forms.length > 0, group: 'Office' },
    { id: 'm-pay', label: 'Contract and pay', Icon: ClipboardSignature, on: true, group: 'Contract and pay' },
    // As its section: never in Musician view (#player-push).
    { id: 'm-alerts', label: 'Alerts', Icon: Bell, on: !preview && !!view && !!personnelId, group: 'This phone' },
    { id: 'm-help', label: 'Help', Icon: LifeBuoy, on: true, group: 'Help' },
  ].filter(s => s.on);
  // The menu in the page's groups, each named when it holds more than one entry.
  const menuGroups = sections.reduce<{ name: string; items: typeof sections }[]>((all, s) => {
    const last = all[all.length - 1];
    if (last && last.name === s.group) last.items.push(s); else all.push({ name: s.group, items: [s] });
    return all;
  }, []);
  const menuReady = !!view || !!error;
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => (shell.current ? liquidTap(shell.current) : undefined), []);
  const landed = !!view;
  useEffect(() => { if (landed && shell.current) liquidArrive(shell.current); }, [landed]);
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(false); // a tap on the menu holds its answer until the player scrolls by hand
  const [here, setHere] = useState('m-next');

  // The section under the menu: the last heading past the middle of the page,
  // or the last section once the page is at its end (a short one never reaches it).
  function spy() {
    const box = scroller.current;
    if (!box || pinned.current) return;
    const line = box.getBoundingClientRect().top + box.clientHeight / 2;
    let id = sections[0].id;
    for (const s of sections) {
      const top = document.getElementById(s.id)?.getBoundingClientRect().top;
      if (top !== undefined && top <= line) id = s.id;
    }
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 4) id = sections[sections.length - 1].id;
    setHere(id);
  }

  const aiming = useRef<(() => void) | null>(null); // stops the jump's re-aim (below)
  function jump(e: React.MouseEvent, id: string) {
    e.preventDefault(); // no #hash: Back stays Back on a Home Screen app
    const heading = document.getElementById(id);
    if (!heading) return;
    pinned.current = true;
    setHere(id);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target = heading.closest('section') ?? heading;
    const go = () => target.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    go();
    // The page can still grow above the section while it scrolls there (the
    // phone steps' pictures load as they pass), which left a chip's first tap
    // on an iPhone far short of its section (Dec 2026). Aim again each time the
    // page's height changes, until the player scrolls by hand or 3 s pass.
    aiming.current?.();
    const main = target.closest('main');
    if (main && typeof ResizeObserver !== 'undefined') {
      const watch = new ResizeObserver(() => { if (pinned.current) go(); });
      const stop = () => { watch.disconnect(); window.clearTimeout(timer); if (aiming.current === stop) aiming.current = null; };
      const timer = window.setTimeout(stop, 3000);
      watch.observe(main);
      aiming.current = stop;
    }
    heading.setAttribute('tabindex', '-1'); // keyboard and screen readers carry on from the section
    heading.focus({ preventScroll: true });
  }
  const byHand = () => { pinned.current = false; aiming.current?.(); };

  // On a phone the menu is a strip wider than the screen: keep the lit entry in it.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const strip = navRef.current;
    const lit = strip?.querySelector<HTMLElement>('[aria-current]');
    if (!strip || !lit || strip.scrollWidth <= strip.clientWidth) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // To the strip's own start padding (the gutter plus a side cutout), past its faded edge (member.css).
    // From the boxes, not offsetLeft: held sideways the strip is static and offsetLeft counts from another parent.
    const left = strip.scrollLeft + lit.getBoundingClientRect().left - strip.getBoundingClientRect().left - parseFloat(getComputedStyle(strip).paddingLeft);
    strip.scrollTo({ left, behavior: still ? 'auto' : 'smooth' });
  }, [here]);

  return (
    // flex (the base .dir-app column), not the staff shell's grid: from 1024px .dir-app saves a column for the nav rail,
    // which a player has none of. Not block: .dir-app is 100dvh + overflow hidden, and only as a flex column does
    // .dir-content shrink to scroll; as a block the page would not scroll on a laptop (Dec 2026).
    // Follows the phone's light/dark like the staff shell; without it <html>
    // went dark and the header took the dark gold over a light page.
    // In the staff Player view the page fills the box under the view's bar, not the
    // whole screen (.dir-app's 100dvh): taller, the box scrolled with every menu jump
    // and slid the player's header and Back under that bar (Dec 2026).
    <div ref={shell} className="dir-app dir-member" data-dir-theme={systemDark ? 'dark' : undefined} style={preview ? { display: 'flex', height: '100%' } : { display: 'flex' }}>
      {/* inert while a part is open: Tab and a screen reader stay in the reader. */}
      <header className="dir-header" inert={!!reading}>
        <div className="dir-header-brand">
          <img src={`${base}${ORG.markFile}`} alt={ORG.orgShortName} className="dir-header-mark" />
          <div>
            {/* The orchestra's name, small, once the page knows who this is. */}
            {name ? <div className="dir-header-sub dir-member-org"><span className="dir-member-org-full">{ORG.brandName}</span><span className="dir-member-org-short">{ORG.orgShortName}</span></div> : null}
            <h1 className="dir-header-title">{name || ORG.appName}</h1>
            <div className="dir-header-sub">{[person?.concertmaster ? 'Concertmaster' : '', person ? chairLine(person) : ''].filter(Boolean).join(' · ') || ORG.orgShortName}</div>
          </div>
        </div>
        <div className="dir-member-header-acts">
          <TextSizeButton />
          <button className="dir-header-icon-btn dir-member-signout" onClick={leave} aria-label={preview ? 'Back to the Office' : 'Sign out'} title={preview ? 'Back to the Office' : undefined}>
            <LogOut size={18} aria-hidden /> <span>{preview ? 'Back' : 'Sign out'}</span>
          </button>
        </div>
      </header>

      <div className="dir-content" ref={scroller} inert={!!reading} onScroll={spy} onWheel={byHand} onTouchStart={byHand} onKeyDown={byHand}>
        <div className="dir-member-layout">
          <nav ref={navRef} className="dir-member-nav no-print" aria-label="On this page" aria-busy={!menuReady}>
            {menuGroups.map(({ name, items }) => (
              <div key={name || 'now'} className="dir-member-nav-group">
                {name && items.length > 1 && <span className="dir-member-nav-label" aria-hidden="true">{name}</span>}
                {items.map(({ id, label, Icon }) => (
                  <a key={id} href={`#${id}`} aria-current={here === id ? 'location' : undefined} onClick={e => jump(e, id)}>
                    <Icon size={16} aria-hidden /> {label}
                  </a>
                ))}
              </div>
            ))}
            {/* Off this page: the members' calendar, news and documents. */}
            {!preview && (
              <a href={base} className="dir-member-nav-out">
                <CalendarDays size={16} aria-hidden /> Calendar and news
              </a>
            )}
          </nav>

          <main className="dir-member-main">
            {view && tour.intro}
            {error && (
              <div role="alert" className="dir-member-error dir-member-error-box">
                <p>{error} {ended ? 'If that is a mistake' : 'If it keeps happening'}, email <a href={`mailto:${ORG.contactEmail}`}>{ORG.contactEmail}</a>.</p>
                {!ended && <button className="dir-tool-btn" onClick={reload}>Try again</button>}
              </div>
            )}

            {/* ── Next call: a .dir-today-card, so it is the look's hero pane
                 (its frost and its slow shine, hub2Glass.css §4) ── */}
            <section className={`dir-today-card dir-member-hero${tonight ? ' dir-member-tonight' : ''}${stage ? ' dir-member-stage' : ''}`} aria-labelledby="m-next">
              <div>
                <h2 id="m-next"><CalendarClock size={16} aria-hidden /> {tonight ? (tonight.type === 'Concert' ? 'Concert today' : 'Today') : 'Next call'}</h2>
                {/* Until the calls are known, the card holds their place. */}
                {!callsReady && !error && (
                  <div className="dir-member-skel" role="status" aria-label="Loading your details">
                    <div style={{ width: '75%', height: 28 }} /><div style={{ width: '55%' }} /><div style={{ width: '90%' }} /><div style={{ width: '40%' }} />
                  </div>
                )}
                {/* A cancelled call before the next one (tonight's, most often) leads the card. */}
                {callsReady && ahead.map(e => (
                  <div key={e.id} className="dir-member-row" role="note">
                    <div>
                      <div className="dir-member-row-title"><s>{e.title || e.type}</s><CallMarks e={e} /></div>
                      <div style={muted}>{e.date === today ? 'Today' : shortDay(e.date)}{callTimes(e) ? ` · ${keepTimes(callTimes(e))}` : ''}</div>
                    </div>
                  </div>
                ))}
                {!callsReady ? null : !next ? (
                  <p style={muted}>{ahead.length ? 'No other calls coming up for you.' : 'No calls coming up for you.'} To reach the office, use Messages below.</p>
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
                      // The day, then each time whole: a line breaks between them, never inside "7:30 PM".
                      <p className="dir-member-hero-when">
                        {/* "December 19" stays together: at Largest the day wrapped to "19 ·" alone. */}
                        <span>{dayLabel(next.date).replace(/ (\d{1,2})$/, '\u00a0$1')}</span>
                        {callTimes(next).split(' · ').filter(Boolean).map((t, i, all) => (
                          <Fragment key={t}> · <span className="dir-member-nowrap">{t}{i === all.length - 1 && zone ? ` ${zone}` : ''}</span></Fragment>
                        ))}
                      </p>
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
                    {/* The music next (#player-groups): the one thing this card is for after
                        when and where. The extra (time off, notes, the phone line, Details) follows it. */}
                    {stage && (stageBook || stageFacts.length > 0 || staged) && (
                      <div className="dir-member-stage-ready">
                        {/* Tonight's whole book: the same button and words as My parts and any other day's card (#concert-book),
                            then tonight's pieces in concert order, the same rows as My parts. */}
                        {stageBook && (
                          <BookButton words={bookWords({ scores: conducted.has(stage.id) })} rows={rowsOf(stageBook.parts)} busy={opening === `book:${stage.id}`}
                              onOpen={el => { void openBook(stageBook.concert, stageBook.parts, 'top', el); }} />
                        )}
                        {cardPieces}
                        {(stageFacts.length > 0 || staged) && (
                          <ul aria-label="Ready for tonight">
                            {stageFacts.map(f => <li key={f}><Check size={14} aria-hidden /> {f}</li>)}
                            {staged && (awake
                              ? <li><Check size={14} aria-hidden /> Screen kept awake</li>
                              : <li>The screen may dim or lock here: set Auto-Lock to Never</li>)}
                          </ul>
                        )}
                        {stageBook && concertDownload(stageBook.concert, stageBook.parts, false)}
                        {staged && !guided && (
                          <p className="dir-member-stage-guide">
                            Before you go on: turn on Do Not Disturb, set Auto-Lock to Never, and have the battery above half. The Hub cannot check these for you.{' '}
                            <button type="button" className="dir-tool-btn" onClick={() => { setGuided(true); try { localStorage.setItem(STAGE_GUIDE_KEY, '1'); } catch { /* private mode: it shows again */ } }}>Got it</button>
                          </p>
                        )}
                      </div>
                    )}
                    {/* One tap to the music (#open-my-part). The stage card above has its own. One part alone opens
                        as itself; more is the whole book, with My parts' and the stage card's words (#concert-book). */}
                    {!stage && openNext && (() => {
                      const only = openNext.parts.length === 1 && 'part' in openNext.parts[0] ? openNext.parts[0] : null;
                      const busy = opening === (only ? only.part.path : `book:${openNext.call.id}`);
                      const other = openNext.call.id !== next.id ? openNext.call.title || 'the concert' : '';
                      if (!only) {
                        const rows = rowsOf(openNext.parts);
                        return (
                          <>
                            <BookButton className="dir-member-open-next" words={bookWords({ scores: conducted.has(openNext.call.id), rehearsal: openNext.call.type !== 'Concert' })}
                              rows={rows} busy={busy} forWhat={other} onOpen={el => { void openBook(openNext.call, openNext.parts, 'top', el, 'next'); }} />
                          </>
                        );
                      }
                      return (
                        <button className="dir-member-stage-book dir-member-open-next" disabled={busy}
                          onClick={e => { void openPart(only.part, only.pieceTitle, 'top', e.currentTarget); }}>
                          <FileMusic size={20} aria-hidden />
                          <span>{busy ? openingLabel(progress) : 'Open my part'}</span>
                          <small>{`${only.pieceTitle}: ${only.part.label}`}{other ? `, ${other}` : ''}</small>
                        </button>
                      );
                    })()}
                    {!stage && cardPieces}
                    {!stage && openNext && concertDownload(openNext.call, openNext.parts, false)}
                    {storing && !fetching && <p role="status" style={muted}>Storing your parts on this device: {storing.done} of {storing.total}. Keep the Hub open.</p>}
                    {errorLine('top')}
                    <div className="dir-member-hero-extra">
                      <p className="dir-member-hero-timeoff">{timeOffBit(next)}</p>
                      {next.notes && <div className="dir-member-hero-notes"><ClampedText lines={3} moreLabel="More" lessLabel="Less"><NotesText text={next.notes} /></ClampedText></div>}
                      {ORG.dayOfPhone && (
                        <p className="dir-member-hero-call">
                          <Phone size={14} aria-hidden /> Running late or can't make it on the day? Call {ORG.dayOfPhone.name}:{' '}
                          <a href={`tel:${ORG.dayOfPhone.phone.replace(/[^\d+]/g, '')}`}>{ORG.dayOfPhone.phone}</a>
                        </p>
                      )}
                      {/* The call's own page, in the app (#next-details). */}
                      {!preview && <p className="dir-member-more"><Link to={`/event/${next.id}`}>Details</Link> <ShareButton url={shareUrl(`/event/${next.id}`)} title={next.title || 'Call'} /></p>}
                      {/* With nothing after it, the calendar link stays on this card (Coming up holds it otherwise). */}
                      {!preview && after.length === 0 && <p className="dir-member-more"><a href={`${base}calendar`}>Full calendar</a></p>}
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* ── To do (#player-todo): what needs the player, one button each ── */}
            <PlayerTodo toSign={toSign} forms={forms} urgent={posts.filter(a => a.priority === 'urgent')}
              personnelId={!preview && view ? personnelId : ''} jump={jump} day={shortDay}
              formHref={id => `${base.replace(/\/$/, '')}${formPath(id)}`} />

            {/* Under the Next call card, so the call is the first thing a phone shows. */}
            {!preview && !coachHidden && <InstallCoach onHide={() => setCoachHidden(true)} />}

            {/* ── Coming up: every call after the next, out of the Next call card so that card is one call ── */}
            {after.length > 0 && (
              <section className="dir-member-calls" aria-labelledby="m-calls">
                <h2 id="m-calls"><CalendarDays size={16} aria-hidden /> Coming up</h2>
                <ul className="dir-member-list" aria-label="After that">
                  {after.map(e => (
                    <li key={e.id} className="dir-member-row">
                      <a className="dir-member-after" href={`${base}event/${e.id}`}>
                        <span className="dir-member-row-title">{isCancelled(e) ? <s>{e.title || e.type}</s> : e.title || e.type}<CallMarks e={e} /></span>
                        <span style={muted}>{[shortDay(e.date), keepTimes(callTimes(e)), e.location].filter(Boolean).join(' · ')}</span>
                      </a>
                      {timeOffBit(e)}
                    </li>
                  ))}
                </ul>
                {!preview && <p className="dir-member-more"><a href={`${base}calendar`}>Full calendar</a></p>}
              </section>
            )}

            {/* ══ Music: my parts, the program, my library ══ */}
            <div className="dir-member-group">
            <h2 className="dir-member-group-title" id="g-music">Music</h2>

            {/* ── My parts: one list per concert (Grant, 2026-12-19: "Just put it all under the concert order") ── */}
            <section aria-labelledby="m-parts">
              <h3 id="m-parts"><Music size={16} aria-hidden /> My parts</h3>
              {!partsReady ? null : myParts.length === 0 && savedOnly.length === 0 ? (
                <p style={muted}>No parts are up for your chair yet. The office posts them here when they are ready.</p>
              ) : (
                <>
                  {/* Each coming concert, in date order: its whole book at the TOP, a rehearsal's own order beside it, then every piece in concert order. */}
                  {music.sections.map(({ concert, list, book, before }) => (
                    <article key={concert.id} className="dir-member-concert" aria-labelledby={`m-concert-${concert.id}`}>
                      <h4 id={`m-concert-${concert.id}`} className="dir-member-concert-title">
                        <span>{concert.title || 'Concert'}</span><span className="dir-member-concert-day">{shortDay(concert.date)}</span>
                      </h4>
                      {leadOn(concert.id) && <p className="dir-member-concert-lead">You are principal, {leadOn(concert.id)}</p>}
                      {book && (
                        <BookButton words={bookWords({ scores: conducted.has(concert.id) })} rows={rowsOf(book.parts)} busy={opening === `book:${concert.id}`}
                          onOpen={el => { void openBook(concert, book.parts, 'list', el, 'book'); }} />
                      )}
                      {book && concertDownload(concert, book.parts, true)}
                      {before.map(o => orderButton(o))}
                      <ol className="dir-member-pieces" role="list" aria-label={`${concert.title || 'Concert'}, in concert order`}>
                        {list.map(p => pieceRow(p, partsOn(p, [concert]), studyScores(p, [concert]), music.rowIds.get(`${concert.id}|${p.id}`), concert.id))}
                      </ol>
                      {!preview && <ShareButton url={shareUrl(`/event/${concert.id}`)} title={concert.title || 'Concert'} />}
                    </article>
                  ))}
                  {/* Music on no coming concert's program (a rehearsal's own pieces), and a rehearsal order with no concert after it. */}
                  {(music.other.length > 0 || music.looseOrders.length > 0) && (
                    <article className="dir-member-concert" aria-labelledby="m-concert-other">
                      <h4 id="m-concert-other" className="dir-member-concert-title"><span>{music.sections.length ? 'Other music' : 'Your music'}</span></h4>
                      {music.looseOrders.map(o => orderButton(o))}
                      {music.other.length > 0 && (
                        <ol className="dir-member-pieces" role="list" aria-label="Other music">
                          {music.other.map(({ piece, parts, scores }) => pieceRow(piece, parts, scores, music.rowIds.get(`|${piece.id}`)))}
                        </ol>
                      )}
                    </article>
                  )}
                </>
              )}
              {/* Copies this phone still keeps of parts no coming call lists: folded, to open or to remove. */}
              {savedOnly.length > 0 && (
                <details className="dir-member-older">
                  <summary>Older parts kept on this phone ({savedOnly.length})</summary>
                  {savedOnly.map(p => {
                    const gone = partsReady && !postedPaths.has(p.path);
                    return (
                      <div key={p.key} className="dir-member-row">
                        <div className="dir-line-title">{p.pieceTitle}</div>
                        <ul className="dir-line-list">
                          <li>
                            <button className="dir-line-item" onClick={e => { void openPart(p, p.pieceTitle, 'list', e.currentTarget); }} disabled={opening === p.path}>
                              <FileMusic aria-hidden />
                              <span className="dir-line-text">
                                <span className="dir-line-name">{opening === p.path ? openingLabel(progress) : p.label}</span>
                                {gone && <span className="dir-line-meta"><span className="dir-line-tag">No longer posted</span></span>}
                              </span>
                              <ChevronRight className="dir-line-go" aria-hidden />
                            </button>
                          </li>
                        </ul>
                        {gone && <button className="dir-tool-btn" onClick={() => { void removeSaved(p); }}>Remove from this device</button>}
                      </div>
                    );
                  })}
                </details>
              )}
              {errorLine('list')}
            </section>

            {/* ── My library: the player's own PDFs, theirs alone (#reader-library) ── */}
            {LIBRARY_SHOWN && libraryOwner && (
              <section aria-labelledby="m-library">
                <h3 id="m-library"><LibraryIcon size={16} aria-hidden /> My library</h3>
                <Suspense fallback={null}><Library owner={libraryOwner} uid={uid} mutedStyle={muted} hubParts={setlistParts} fetchHubPart={fetchSetlistPart} today={today} layerFor={sectionLayer} handed={libraryOwner === personnelId ? handedPart : undefined} /></Suspense>
              </section>
            )}

            </div>

            {/* ══ Office: the office's posts, my messages, my requests, its forms ══ */}
            <div className="dir-member-group">
            <h2 className="dir-member-group-title" id="g-office">Office</h2>

            {/* ── The office's posts (#office-posts): two, then "Show N more" ── */}
            {posts.length > 0 && (
              <section aria-labelledby="m-news">
                <h3 id="m-news"><Megaphone size={16} aria-hidden /> From the office</h3>
                {(allPosts ? posts : posts.slice(0, 2)).map(a => {
                  const files = [...announcementPictures(a), ...announcementDownloads(a)];
                  return (
                    <div key={a.id} className="dir-member-row">
                      <div>
                        <div className="dir-member-row-title">
                          {a.title}
                          {a.priority === 'urgent' ? <span style={{ ...chip, background: 'var(--member-warn)', color: 'var(--member-warn-ink)' }}>Urgent</span>
                            : a.priority === 'important' ? <span style={quietChip}>Important</span> : null}
                        </div>
                        {!preview && <ShareButton url={shareUrl(`/announcements#ann-${a.id}`)} title={a.title} />}
                        {a.body && <ClampedText className="dir-member-post-body"><NotesText text={a.body} /></ClampedText>}
                        {(a.links?.length || files.length) ? (
                          <div className="dir-member-post-links">
                            {(a.links ?? []).map((l, i) => (
                              <a key={`l${i}`} href={l.url.startsWith('/') ? `${base.replace(/\/$/, '')}${l.url}` : l.url}
                                {...(l.url.startsWith('/') ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
                                <Link2 size={14} aria-hidden /> {l.label}
                              </a>
                            ))}
                            {files.map((f, i) => (
                              <a key={`f${i}`} href={f.url} target="_blank" rel="noopener noreferrer"><Paperclip size={14} aria-hidden /> {f.name}</a>
                            ))}
                          </div>
                        ) : null}
                        <div style={muted}>{fmtMonthDay(new Date(a.publishAt ?? a.createdAt))}</div>
                      </div>
                    </div>
                  );
                })}
                {posts.length > 2 && (
                  <button type="button" className="dir-tool-btn" aria-expanded={allPosts} onClick={() => setAllPosts(v => !v)}>
                    {allPosts ? 'Show fewer' : `Show ${posts.length - 2} more`}
                  </button>
                )}
              </section>
            )}

            {/* ── Messages from the office, and my section's chat link (#messages) ── */}
            {preview ? (
              <section aria-labelledby="m-office">
                <h3 id="m-office"><MessageCircle size={16} aria-hidden /> Messages</h3>
                <p style={muted}>Not shown in Player view, so looking here never marks a player's messages as read.</p>
              </section>
            ) : view && personnelId && (
              <MemberMessages personnelId={personnelId} sections={playerSections(person, view, calls.map(e => e.id))} mutedStyle={muted} />
            )}

            {/* ── Time off and part requests (#member-requests) ── */}
            {view && personnelId && (
              <MemberRequests mine={mine} ask={askFor} calls={calls} pieces={pieces} preview={!!preview} mutedStyle={muted}
                rows={myParts} onOpen={openRequest} opening={opening} openingWord={openingLabel(progress)} partError={errorLine('requests')} />
            )}

            {/* ── Forms to fill in (the office's "Any player with the link" forms) ── */}
            {forms.length > 0 && (
              <section aria-labelledby="m-forms">
                <h3 id="m-forms"><ClipboardList size={16} aria-hidden /> Forms</h3>
                {forms.map(f => (
                  <div key={f.id} className="dir-member-row">
                    <div>
                      <div className="dir-member-row-title">{f.title}</div>
                      {f.deadline && <div style={muted}>Answers needed by {shortDay(f.deadline)}</div>}
                    </div>
                    <a className="dir-btn dir-btn-primary" href={`${base.replace(/\/$/, '')}${formPath(f.id)}`}>Fill it in</a>
                  </div>
                ))}
              </section>
            )}

            </div>

            {/* ══ Contract and pay: the group's heading is the section's ══ */}
            <div className="dir-member-group">
            <h2 id="m-pay" className="dir-member-group-title">Contract and pay</h2>
            <section aria-labelledby="m-pay">
              {!view ? null : contracts.length === 0 ? (
                <p style={muted}>No contract yet. The office will send it.</p>
              ) : contractOrder(contracts, events).map(c => {
                const mine = payments.filter(p => p.contractId === c.id);
                const words = contractWords(c, mine);
                const head = contractHeading(c, events);
                const fee = c.status === 'Void' ? null : feeWords(c);
                // The office's own agreement, its figures filled in (#contract-accept).
                const terms = c.termsText?.trim() && c.status !== 'Void' ? resolveContractTokens(c.termsText, c, ORG.orgFullName) : '';
                const offer = c.status === 'Sent' && !!terms;
                // The calls it covers (#contract-calls), calledIds' own answer.
                const { calls: covers, note: coversNote } = pageContractCalls(c, yearEvents, events, today, since);
                // The heading is a button when a tap has something to do (#contract-tap).
                const hasCalls = covers.length > 0 || !!coversNote;
                const callsOpen = folds[c.id]?.calls ?? offer;
                const termsOpen = folds[c.id]?.terms ?? offer;
                const tap = contractTap(offer, [...(hasCalls ? [callsOpen] : []), ...(terms ? [termsOpen] : [])]);
                const heading = <><span className={`dir-contract-pill ${c.status}`}>{words.pill}</span><span className="dir-member-contract-title">{head.title}</span></>;
                return (
                  <div key={c.id} className="dir-member-contract" style={{ padding: '8px 0', borderBottom: '1px solid var(--dir-border)' }}>
                    {tap === 'none' ? <div className="dir-member-contract-head">{heading}</div> : (
                      <button type="button" className="dir-member-contract-head" aria-expanded={tap === 'accept' ? undefined : tap === 'close'} onClick={e => tapContract(c, tap, e.currentTarget)}>
                        {heading}<ChevronDown className="dir-member-contract-go" size={18} aria-hidden />
                      </button>
                    )}
                    {head.sub && <div style={muted}>{head.sub}</div>}
                    {/* How the money adds up (rate × count, doubling, cartage): the staff sheet's own table. */}
                    {fee && (feeBreakdown(c) ? <CompensationTable contract={c} player /> : <div style={{ fontSize: 'var(--m-15)', marginTop: 6 }}>{fee.label}</div>)}
                    {fee?.note && <div style={muted}>{fee.note}</div>}
                    {words.note && <div style={{ fontSize: 'var(--m-15)', marginTop: 4 }}>{words.note}</div>}
                    {words.line && <div style={{ fontSize: 'var(--m-15)', fontWeight: 700, marginTop: 4 }}>{words.line}</div>}
                    {mine.map(p => (
                      <div key={p.id} style={muted}>
                        {formatDate(p.paidOn, { month: 'short', day: 'numeric' })}: {formatCents(p.amountCents)} by {PAY_METHOD_LABEL[p.method] ?? p.method}{p.reference ? ` (${p.reference})` : ''}
                      </div>
                    ))}
                    {hasCalls && (
                      <details className="dir-member-agreement" open={callsOpen} onToggle={e => setFold(c.id, { calls: e.currentTarget.open })}>
                        <summary>{[covers.length === 1 ? 'The call on this contract.' : `The ${covers.length} calls on this contract.`, coversNote].filter(Boolean).join(' ')}</summary>
                        {/* Each call opens its own page (as Next call's Details); a cancelled one, and the staff Player view, stay text. */}
                        <ul className="dir-member-calls">{covers.map(e => <li key={e.id}>{preview || isCancelled(e) ? callLine(e) : <Link to={`/event/${e.id}`}>{callLine(e)}</Link>}</li>)}</ul>
                      </details>
                    )}
                    {terms && (
                      <details className="dir-member-agreement" open={termsOpen} onToggle={e => setFold(c.id, { terms: e.currentTarget.open })}>
                        <summary>The agreement</summary>
                        <div className="dir-contract-terms"><NotesText text={terms} /></div>
                      </details>
                    )}
                    {offer && (confirming === c.id ? (
                      <div id={`m-accept-${c.id}`} className="dir-member-accept" role="group" aria-label="Confirm your signature">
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
                      <button id={`m-accept-${c.id}`} className="dir-btn dir-btn-primary dir-member-accept-btn" disabled={!!preview} onClick={() => { setAcceptNote(null); setConfirming(c.id); }}>
                        <ClipboardSignature size={15} aria-hidden /> I accept
                      </button>
                    ))}
                    {acceptNote?.id === c.id && (
                      <p role="alert" className="dir-member-error" style={{ marginTop: 8 }}>
                        {acceptNote.text} If it keeps happening, email <a href={`mailto:${ORG.contactEmail}`}>{ORG.contactEmail}</a>.
                      </p>
                    )}
                    {canPrintContract(c) && (
                      <>
                        <button className="dir-tool-btn dir-member-print-btn" onClick={() => printContract(c)}>
                          <Printer size={15} aria-hidden /> Print or save a copy
                        </button>
                        {/* Off-screen, never display:none (.dir-signup-print-host). */}
                        <div className="dir-signup-print-host" aria-hidden="true">
                          <div ref={el => { if (el) printHosts.current.set(c.id, el); else printHosts.current.delete(c.id); }}>
                            <ContractPrintSheet contract={c} calls={covers} callsNote={coversNote} />
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
              {view?.contact.payMethod ? (
                <p style={{ ...muted, marginTop: 10, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <Wallet size={13} aria-hidden style={{ flex: 'none' }} /> We pay you by {PAY_METHOD_LABEL[view.contact.payMethod as keyof typeof PAY_METHOD_LABEL] ?? String(view.contact.payMethod)}
                  {view.contact.payHandle ? ` to ${String(view.contact.payHandle)}` : ''}. Not right? Tell the office.
                </p>
              ) : null}
            </section>
            </div>

            {/* ══ This phone: alerts, and the Home Screen steps once hidden. Never in Musician view. ══ */}
            {!preview && view && personnelId && (
              <div className="dir-member-group">
                <h2 className="dir-member-group-title" id="g-phone">This phone</h2>
                {/* ── Alerts on this phone (#player-push): staff must not sign their own phone up as a player. ── */}
                <MemberAlerts personnelId={personnelId} mutedStyle={muted} onShowSteps={showCoach} />
              </div>
            )}

            {/* ══ Help, last and apart: bigger words, the tour again, the phone steps again (hidden ones come back from here), a person, paper ══ */}
            <div className="dir-member-group">
              <PlayerHelp onTour={tour.open} onPhoneSteps={!preview && coachHidden && coachApplies() ? showCoach : undefined} onMessages={e => jump(e, 'm-office')} />
            </div>
            {tour.dock}
          </main>
        </div>
      </div>
      {reading && (
        <Suspense fallback={null}>
          <PartReader key={reading.place.kind === 'part' ? reading.place.path : `${reading.place.kind}:${reading.place.call.id}`} bytes={reading.bytes} title={reading.title} fileName={reading.fileName} note={reading.note} opener={reading.opener} marks={readerMarks} pieces={reading.pieces}
            setlist={reading.set?.rows.map(({ part, paths, ...row }) => ({ ...row, here: paths.includes(reading.place.kind === 'part' ? reading.place.path : ''),
              open: part ? () => { void openPart(part, row.title, reading.set!.at, reading.opener, undefined, reading.set); } : undefined }))}
            {...(reading.viewOnly ? { viewOnly: true } : { scoreFor })}
            startPage={reading.startPage} onTurned={page => { if (uid && !reading.viewOnly) rememberOpen({ uid, what: reading.place, owner: reading.marks?.ownerId ?? '', page }); }}
            onClose={() => { if (uid) forgetOpen(); setReading(null); }} />
        </Suspense>
      )}
    </div>
  );
}
