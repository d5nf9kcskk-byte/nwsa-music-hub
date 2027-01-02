import '../director.css';
import '../uiUpdates.css';
import '../dirShell.css';
import '../hub2Staff.css'; // the look's staff rules, which the page had from the staff app before it loaded alone
import '../personnel/personnel.css';
import './memberScale.css';
import './member.css';
import '../signups/signups.css'; // the printed contract's sheet and its off-screen host
import { createPortal } from 'react-dom';
import { Fragment, lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { LogOut, BookOpen, ChevronRight, CalendarClock, CalendarDays, Music, FileMusic, Library as LibraryIcon, ClipboardSignature, ClipboardList, Wallet, FileDown, MapPin, MessageCircle, Inbox, Phone, Printer, Download, Check, Bell, Megaphone, Timer, AudioLines, Paperclip, Link2, X, LifeBuoy, ChevronDown, UserRound } from 'lucide-react';
import { ref as storageRef, getBlob } from 'firebase/storage';
import { auth, storage } from '../firebaseAuth';
import { useEvents } from '../hooks/useEvents';
import { useRepertoire } from '../hooks/useRepertoire';
import { useSignupForms } from '../hooks/useSignups';
import { homeAnnouncementOrder, useAnnouncements, useMinuteTick, visibleAnnouncements } from '../hooks/useAnnouncements';
import { useMyRequests } from '../hooks/useMemberRequests';
import { ClampedText } from '../../shared/ClampedText';
import { Pick } from '../../shared/Pick';
import { CalendarSync } from '../../shared/CalendarSync';
import { PostMark, PostText } from '../../shared/PostText';
import { useModalA11y } from '../../shared/useModalA11y';
import { fmtMonthDay } from '../../shared/dates';
import { noteAlone } from '../../shared/changeNoteEs';
import { ShareButton } from '../../shared/ShareButton';
import { forSections } from '../../shared/postAudience';
import { announcementDownloads, announcementPictures } from '../../shared/announcementMedia';
import { formPath } from '../../shared/formLink';
import { FIXTURES_ON } from '../hooks/fixtures';
import {
  FIXTURE_CONCERT_PERSONNEL, FIXTURE_CONTRACTS, FIXTURE_MEMBER_PERSONNEL_ID, FIXTURE_PAYMENTS, FIXTURE_PERSONNEL, FIXTURE_PERSONNEL_CONTACTS, FIXTURE_SERVICE_ATTENDANCE,
} from '../hooks/fixturesAdult';
import { ROSTER_ENDED, isStringBook, memberView, pieceParts, callsUntil, orgClock, sectionWriterUntil, type MemberView } from '../../shared/memberView';
import { canSave } from './partHandOver';
import { LIBRARY, MARK_IMAGES, notePartOpened, partsOpened, clearParts, deletePart, forgetOpen, getPart, getPages, putPages, isUpdated, listParts, openingLabel, openPlace, partFileName, listCheckedParts, putPart, readPart, rememberOpen, rememberOwner, rememberedOwner, sha256Hex, type OpenWhat, type StoredPart } from './partStore';
import { isDithered, isSha256, unpackPages, type PageImage, type PageSize } from '../../shared/pageBundle';
import { bookSpans, markKey, pageRef, partWords, pieceStarts, wholePart, type PartSpan, type BookPiece, type LayerSeat, type ReaderMarks } from './partPages';
import type { ScoreDoor } from './StudyView';
import { calledIds, isRehearsal, rehearsalNow, withPodium } from '../personnel/personnelOrder';
import { askPlayers } from '../personnel/rehearsalPeople';
import type { RowOf } from '../personnel/RehearsalPanel';
import { displayName, firstName } from '../../shared/personName';
import { concertPieces, partBookEntries, type BookEntry } from '../personnel/concertRoster';
import { formatCents } from '../personnel/contractMoney';
import { resolveContractTokens } from '../personnel/contractTerms';
import { CompensationTable, ContractPrintSheet } from '../personnel/ContractSheet';
import { printViaPopup } from '../../shared/printPopup';
import { termsSeen } from '../../shared/contractAccept';
import { partRights, rightsBlock, type PartRights } from '../../shared/partRights';
import { NotesText } from '../../public/components/NotesText';
import { formatDate, keepTimes } from '../utils';
import {
  BOOK_NO_SIGNAL, PART_NO_SIGNAL, PartRefused, PartUnavailable, bookRows, bookWords, callLine, callPlan, callTimes, canPrintContract, concertSheet, numbered, type ConcertSheet, chairLine, chairOnFile, coachApplies, coachDismissed, DOWNLOAD_NOT_KEPT, downloadStopped, downloadUnchecked, homeScreenFirst, thisDevice,
  contractHeading, contractOrder, contractTap, contractWords, feeWords, isCancelled, isChanged, pageContractCalls, partAnswerError, playerEnsembleIds, playerForms,
  rehearsalPieces, setCoachDismissed, signOutQuestion, zoneName,
  feeBreakdown, partDates, pieceState, PIECE_WORDS, PIECE_MARK, playerSections,
} from './playerPage';
import { pieceRowId, type RequestOpens } from './playerPage';
import { PAY_METHOD_LABEL, type CalendarEvent, type Contract, type Payment, type Personnel, type RepertoirePiece } from '../types';
import { ORG } from '../../org';
import { MemberMessages } from '../office/MemberMessages';
import { MemberRequests } from './MemberRequests';
import { MemberProfile, type ProfileFields } from './MemberProfile';
import { BookButton } from './ConcertBooks';
import { InstallCoach } from './InstallCoach';
import { MemberAlerts } from './MemberAlerts';
import { PlayerTodo } from './PlayerTodo';
import { TextSizeButton } from './TextSize';
import { usePlayerTour } from './PlayerTour';
import { PrincipalPanel, SectionChairs } from './SectionChairs';
import { sectionChairs, sectionDesks, type MemberSection } from '../../shared/sectionLead';
import { applyPartChange } from '../personnel/partAssignment';
import { PlayerHelp } from './PlayerHelp';
import { liquidArrive, liquidTap } from './liquidTap';
import { recordActivity } from '../hooks/useActivityLog';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router';
import { playerHashTarget } from '../../shared/playerLinks';
import { useSystemDark } from '../../public/theme';
import { EmailText } from '../../shared/EmailText';
import { ask } from '../../shared/overlayBack';
import { loadAgain } from '../../shared/reloadOnce';

/**
 * A player's own home (#member-sign-in, personnel orgs only): the next rehearsal,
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
        <div><button type="button" className="dir-tool-btn" style={{ minHeight: 44, padding: '0 12px', fontSize: 'var(--m-15)', fontWeight: 700 }} onClick={loadAgain}>Try again</button></div>
      </div>
    </div>
  );
}

declare const __ORG_READER__: 'on' | 'read-only' | 'off';
declare const __ORG_STANDALONE__: boolean;
/** The reader add-on is in this build (#reader-addon): on or read-only. Off, a part is handed over as a file (PartFile) and no marks code ships. */
const READS = __ORG_READER__ !== 'off';
const PartReader = lazy(() => (READS ? import('./PartReader') : import('./PartFile')).catch(() => ({ default: ReaderUnavailable })));
/** The metronome and the tuner with no part open (#reader-home-tools). */
const HomeTools = lazy(() => (READS ? import('./HomeTools') : Promise.reject(new Error('no reader'))).catch(() => ({ default: (): null => null })));
/** Rename a part (#part-rename): asked for only in Player view, by those who may; a player's page never loads it. */
/** This rehearsal's order and players, in the reader (#rehearsal-panel): the conductor's, and the office's in Player view. */
const OfficeRehearsal = lazy(() => import('../personnel/RehearsalPanel'));
const RehearsalPanel = lazy(() => import('../personnel/RehearsalPanel').then(m => ({ default: m.RehearsalPanel })));
const RenamePart = lazy(() => import('../personnel/ReplacePart').then(m => ({ default: m.RenamePart })));
/** My library (#reader-library): its code loads when the page shows it, never with the page. A failed load shows nothing. It is the reader's: no reader, no library. */
const Library = lazy(() => (READS ? import('./Library') : Promise.reject(new Error('no reader'))).catch(() => ({ default: () => null })));
/** My library on the player page (#reader-library): hidden from every player since 2026-12-19. Grant: "For now, hide
 *  my library from everyone's view. That's just confusing it all the more." Off, no menu row, no section, and the
 *  Library chunk never loads; nothing is deleted. Turning it back on is this one word. */
const LIBRARY_SHOWN = false;

/** The strip's own places on a phone (#short-menu); every other section is in its last entry, More. The laptop's side menu lists them all. */
const MENU_MAIN = ['m-next', 'm-parts', 'm-office', 'm-pay'];
/** The strip takes more lines where the words are big (member.css), and a section stops under whatever it takes. Over a
 *  quarter of the screen (a phone's own very large text) it is not pinned: it scrolls away, and a section stops at the top. */
const stripHeight = (strip: HTMLElement) => {
  const watch = new ResizeObserver(() => {
    strip.toggleAttribute('data-tall', strip.offsetHeight > innerHeight / 4);
    const pinned = getComputedStyle(strip).position === 'sticky';
    strip.parentElement?.style.setProperty('--m-strip', `${pinned ? strip.offsetHeight : 0}px`);
  });
  watch.observe(strip);
  return () => watch.disconnect();
};

/** What I play, never the books I only bow (#concertmaster): the concert's
 *  part book and the parts kept ahead. */
const playing = <T extends { bowing: boolean }>(xs: T[]) => xs.filter(x => !x.bowing);

/** `opener`: the part's button, which takes focus back when the reader closes.
 *  `marks`: whose marks the reader keeps, and each part's path and the sha256
 *  of the copy that is open (#reader-markings). Absent in the Musician view. */
/** `spans`: which part's copy each page is, for the day it was opened (#part-dates); `marks` has the same only once the page knows whose they are. */
type Reading = { bytes: Uint8Array; title: string; fileName: string; note?: string; opener?: HTMLElement; spans?: PartSpan[]; marks?: ReaderMarks; pieces?: BookPiece[]; place: OpenWhat; startPage?: number; /** Where that is in the player's own order (#reader-rearrange). */ startPlace?: number; viewOnly?: true; /** #save-all */ saveAll?: true; /** A score's: it has no row to take it from. */ composer?: string; set?: OnSet };
/** A single part's concert program for the reader's Setlist (#reader-setlist): each piece, and their parts of it: the first is the one it opens. */
type SetPiece = { no?: number; title: string; by?: string; composer?: string; mark?: string; mine: { path: string; label: string; sha256?: string }[] };
type OnSet = { rows: SetPiece[]; at: Where };
/** Where a part was opened from: My parts, or a part request. Parts open only from those (Grant, 2026-12-19). */
type Where = 'list' | 'requests';
/** Back where the player was (#reader-resume): the page, and whose marks were on it (the page may not know yet). */
type Back = { page: number; place?: number; owner: string };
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

/**
 * A kept part copy's pages as pictures (#reader-page-images): from this device,
 * else from the Hub (memberPart `{ path, pages: size }`, the part's own guard),
 * then kept beside the part. Only for a part this device keeps (a study score
 * is kept nowhere, so it gets none). Null: none yet, or no signal; the reader
 * then draws that part with pdf.js.
 */
const pagesAsked = new Map<string, Promise<PageImage[] | null>>();
function partPages(uid: string, path: string, sha256: string, size: PageSize): Promise<PageImage[] | null> {
  if (!uid || !path.startsWith('members/parts/') || !isSha256(sha256)) return Promise.resolve(null);
  const k = `${uid}|${sha256}|${size}`;
  const had = pagesAsked.get(k);
  if (had) return had;
  const job = (async () => {
    if (!(await getPart(uid, path).catch(() => undefined))) return null;
    const kept = await getPages(uid, sha256, size).catch(() => undefined);
    if (kept && !isDithered(kept)) return unpackPages(kept);
    const url = endpoint('memberPart');
    const user = auth?.currentUser;
    if (!url || !user) return null;
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, pages: size }),
    });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const pages = unpackPages(bytes);
    if (pages) await putPages(uid, sha256, size, bytes).catch(() => {});
    return pages;
  })().catch(() => null);
  pagesAsked.set(k, job);
  // Only the last few in memory (they stay on the device): a whole book's pictures filled an iPhone (#reader-phone-memory).
  while (pagesAsked.size > 6) pagesAsked.delete(pagesAsked.keys().next().value as string);
  // A miss is asked again next time (the pictures may have been made meanwhile).
  void job.then(p => { if (!p) pagesAsked.delete(k); });
  return job;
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

/** This visit's last answer and the section on screen with its height there, in memory only: coming back from an event's
 *  page shows the same place at once, while a fresh answer is asked for. A section and not a distance: what is above it
 *  can be gone by then (the welcome shows once). */
let last: { uid: string; view: MemberView } | undefined;
let leftAt: { id: string; top: number } | undefined;
const noteLeftAt = (id: string, top?: number) => { leftAt = top === undefined ? undefined : { id, top }; };

function useMemberView(preview?: MemberView) {
  const [view, setView] = useState<MemberView | null>(() => preview ?? (FIXTURES_ON && !auth ? fixtureView()
    : last && last.uid === auth?.currentUser?.uid ? last.view : null));
  useEffect(() => {
    const uid = auth?.currentUser?.uid;
    if (!preview) last = view && uid ? { uid, view } : undefined;
  }, [preview, view]);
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
  /** Their own details (#my-profile): the Hub checks and keeps them, and answers with the page's whole view.
   *  Throws the Hub's own words when it refuses. A fixture build has no Hub: the page's own copy changes. */
  const saveProfile = useCallback(async (details: Partial<ProfileFields>) => {
    if (FIXTURES_ON && !auth) { setView(v => v && { ...v, contact: { ...v.contact, ...details } }); return; }
    const url = endpoint('memberHome');
    const user = auth?.currentUser;
    if (!url || !user) throw new Error('Not saved: sign in again, then try.');
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ details }),
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(20000) : undefined,
    }).catch(() => null);
    if (!res) throw new Error('Not saved: that did not reach the Hub. Check your internet and try again.');
    const data = await res.json().catch(() => null) as { ok?: boolean; view?: MemberView; message?: string } | null;
    if (!res.ok || !data?.ok || !data.view) throw new Error(data?.message ?? 'Not saved. Try again.');
    setView(data.view);
  }, []);
  // The Player view's rows come in after the page opens: always the newest, never the first copy.
  return { view: preview ?? view, error, ended, reload, markSigned, assignChair, saveProfile };
}

/** "Ana Ruiz" from "Ruiz, Ana" or "Ruiz,Ana" (the app's one name parser). */
const firstLast = displayName;
const dayLabel = (d: string) => formatDate(d, { weekday: 'long', month: 'long', day: 'numeric' });
const shortDay = (d: string) => formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' }).replace(/ (\d+)$/, '\u00a0$1');

/** "Cancelled" or "Updated" in words (never colour alone). A cancelled call
 *  keeps the office's note (why, or what instead); an updated one shows only
 *  how it stands now, never its note or what it used to be
 *  (#player-no-history). The tags are the staff Today screen's. */
function CallMarks({ e }: { e: CalendarEvent }) {
  const off = isCancelled(e);
  if (!off && !isChanged(e)) return null;
  // The body face, not the title's: these lines sit inside the Next rehearsal's title too.
  const line: React.CSSProperties = { display: 'block', fontFamily: 'var(--hub2-font-body, inherit)', fontSize: 'var(--m-15)', fontWeight: 500, letterSpacing: 0, lineHeight: 1.4, marginTop: 2 };
  const tag = off ? 'Cancelled' : 'Updated';
  return (
    <>
      {' '}<span className={`dir-today-tag ${off ? 'cancelled' : 'changed'}`} style={{ verticalAlign: 'middle' }}>{tag}</span>
      {off && noteAlone(e.changeNote) && <span style={line}>{noteAlone(e.changeNote)}</span>}
    </>
  );
}

/**
 * `preview` is the staff Musician view (MusicianView.tsx): the same page over a
 * view staff built themselves. It writes NOTHING: no activity rows, no
 * message read stamps (Messages is left out), no parts kept on this device,
 * and the exit button goes back to the Admin Panel without clearing anything.
 */
export default function MemberApp({ user, signOut, preview, previewLoading, staff }: {
  user: User; signOut: () => void; preview?: MemberView;
  /** Player view only: the contracts or the concert records have not answered, so nothing here is "none" yet. */
  previewLoading?: boolean;
  /** Player view only (#one-destination): the office member's own marks (staff:<uid>, the Music Library's) and, if
   *  they write it, the Orchestra layer. A part there opens with the same tools as everywhere, and writes nothing of the player's. */
  staff?: { owner: string; seat?: LayerSeat };
}) {
  const { view, error, ended, reload, markSigned, assignChair, saveProfile } = useMemberView(preview);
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
  const callsReady = !!view && !previewLoading && !eventsLoading;
  const partsReady = callsReady && !piecesLoading;
  const [opening, setOpening] = useState('');
  const [homeTool, setHomeTool] = useState<'metro' | 'tuner' | null>(null);
  // The share of the part downloaded so far, while it comes in (readPart).
  const [progress, setProgress] = useState<number | undefined>();
  // Shown where the player tapped: My parts, or a part request.
  const [partError, setPartError] = useState<{ text: string; at: Where } | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const uid = preview ? '' : user.uid || (FIXTURES_ON ? 'fixtures' : '');
  const [saved, setSaved] = useState<StoredPart[]>([]);
  // Sign out is being asked (leave): a second tap while the question is coming opens no second one.
  const leaving = useRef(false);
  // Only parts whose stored bytes still hash to their sha256: every tick on this page stands on that check.
  // `listed`: the first check has come back. Until then nothing is fetched ahead: every part would look missing.
  const [listed, setListed] = useState(false);
  // When each part was last opened on this device (#part-dates). Only where the in-app reader is: nothing else notes an open.
  const [openedLog, setOpenedLog] = useState(() => (READS && uid ? partsOpened(uid) : null));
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
  const { live: calls, rehearsal, ahead, after } = useMemo(() => callPlan(allCalls, today, nowAt), [allCalls, today, nowAt]);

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
      // A TACET score posted on a placeholder is no music of theirs: it never makes a row, here or under Other music.
      .filter(x => (x.piece.tacet ? x.parts.some(p => p.role !== 'score') : x.parts.length || x.scores.length || rank.has(x.piece.id)))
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

  /** A concert book's first page (#concert-front), from the same answer as the book itself. */
  const frontOf = useCallback((c: CalendarEvent) => concertSheet({ org: ORG, concert: c, view, conducts: conducted.has(c.id), program: concertPieces(pieces, c), mineOf: p => playing(partsOn(p, [c])) }), [view, conducted, pieces, partsOn]);
  // Part books (#part-books): per coming concert, my parts in program order, one
  // PDF, with a TACET page for every piece its front sheet calls TACET, so the
  // two agree: the orchestra's own, and a piece with no part for me.
  // That concert's parts only: a part change there governs its book.
  const books = useMemo(() => calls.filter(e => e.type === 'Concert')
    .map(c => {
      const program = concertPieces(pieces, c);
      const { rows } = frontOf(c);
      return { concert: c, parts: partBookEntries(program.map((p, i) => (rows[i].mark === 'TACET' ? { ...p, tacet: true } : p)), new Map(program.map(p => [p.id, playing(partsOn(p, [c]))]))) };
    })
    .filter(b => b.parts.length), [calls, pieces, partsOn, frontOf]);

  // The Next rehearsal's music, as words (rehearsalPieces): never a door to a part.
  const rehearsalMusic = useMemo(() => (partsReady && rehearsal ? rehearsalPieces(rehearsal, calls, pieces) : null), [partsReady, rehearsal, calls, pieces]);

  // My parts is ONE list (Grant, 2026-12-19: "Just put it all under the concert
  // order"): each coming concert in date order, its pieces in concert order,
  // with its whole book at the top. No book in a rehearsal's own order (Grant,
  // 2026-12-19: "Putting more than one of these is very confusing"): the order
  // is on the calendar and from the podium. Music on no coming concert's
  // program comes after, under Other music. `rowIds`:
  // a piece's address (pieceRowId) on its FIRST row only, so a request finds it.
  const music = useMemo(() => {
    const sections = programs.map(({ concert, list }) => ({ concert, list, book: books.find(b => b.concert.id === concert.id) }));
    const onProgram = new Set(programs.flatMap(x => x.list.map(p => p.id)));
    const other = myParts.filter(x => !onProgram.has(x.piece.id));
    const rowIds = new Map<string, string>();
    const seen = new Set<string>();
    const place = (key: string, id: string) => { if (!seen.has(id)) { seen.add(id); rowIds.set(key, pieceRowId(id)); } };
    for (const s of sections) for (const p of s.list) place(`${s.concert.id}|${p.id}`, p.id);
    for (const x of other) place(`|${x.piece.id}`, x.piece.id);
    return { sections, other, rowIds };
  }, [programs, books, myParts]);

  // A player's marks are theirs alone (#reader-markings): kept under their
  // roster row's id. The Player view writes nothing of the player's: there a
  // part opens with the office member's own marks (#one-destination).
  const marksOwner = !READS ? '' : preview ? staff?.owner ?? '' : personnelId;
  // My library is theirs under the same id (#reader-library). Remembered on
  // this device, so it lists and opens in a hall with no signal, where the
  // Hub cannot say who is signed in. Never in Musician view, and never
  // without the reader (#reader-addon).
  useEffect(() => { if (uid && marksOwner) rememberOwner(uid, marksOwner); }, [uid, marksOwner]);
  /** Save all my parts (#save-all): only where the reader is there to put the marks on, and this device can save a file. */
  const [saves] = useState(() => READS && canSave());
  const libraryOwner = preview || !uid || !READS ? '' : marksOwner || rememberedOwner(uid);

  // The last thing asked for is the thing shown: an open that finishes after a later one began shows nothing.
  const openGen = useRef(0);
  const show = (gen: number, r: Reading) => { if (gen === openGen.current) setReading(preview && r.marks ? { ...r, note: r.note ?? PREVIEW_MARKS } : r); };

  /** `kind`: a concert's own book ('next' only from a note an older version left on the device). `back`: where the player was, and whose marks (#reader-resume).
   *  `from`: the entry a tapped piece in the book's list starts at, so the book opens at its first page. `c.saveAll`: to save it whole (#save-all). */
  async function openBook(c: { id: string; title?: string; type?: string; front?: ConcertSheet; saveAll?: true }, parts: BookEntry<{ path: string; label: string; sha256?: string }>[], at: Where, opener?: HTMLElement, kind: 'book' | 'next' = 'book', back?: Back, from?: number) {
    const gen = ++openGen.current;
    const owner = marksOwner || (preview ? '' : back?.owner ?? '');
    setPartError(null);
    setOpening(`${c.saveAll ? 'save' : 'book'}:${c.id}`);
    // The reader names it as the page does (#concert-book): "Winter Concert: all my music".
    const title = `${c.title || (c.type === 'Concert' ? 'Concert' : c.type || 'Concert')}: ${bookWords({ scores: conducted.has(c.id) }).name.toLowerCase()}`;
    if (!preview) recordActivity('part.open', `${title} · ${thisDevice()}`);
    let unkept = false;
    try {
      const [{ PDFDocument }, { addTacetPage }, { addFrontPage }] = await Promise.all([import('pdf-lib'), import('./tacetPage'), import('./frontPage')]);
      const book = await PDFDocument.create();
      // Which part each page of the book is, so marks made here and in the
      // single part are the same marks. A TACET page is one page of no part.
      const inBook: { path?: string; sha256?: string; pages: number; part?: string; piece?: string; composer?: string }[] = [];
      // The page each entry starts on, counted from 1.
      const starts: number[] = [];
      // The concert on one page (#concert-front), no part's page, so it takes no marks and every part keeps its own pages.
      if (c.front) {
        const logo = await fetch(`${import.meta.env.BASE_URL}${ORG.logoFile}`, { signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(4000) : undefined })
          .then(async r => (r.ok ? new Uint8Array(await r.arrayBuffer()) : undefined)).catch(() => undefined);
        await addFrontPage(book, c.front, logo);
        inBook.push({ pages: 1 });
      }
      for (const entry of parts) {
        starts.push(book.getPageCount() + 1);
        if ('tacet' in entry) { await addTacetPage(book, entry.pieceTitle, entry.composer); inBook.push({ pages: 1, composer: entry.composer, piece: entry.pieceTitle }); continue; }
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
        if (READS) inBook.push({ composer: pieces.find(p => p.id === entry.pieceId)?.composer, path: part.path, sha256: bytes === kept?.bytes ? kept.sha256 : await sha256Hex(bytes), pages: src.getPageCount(), part: partWords(pieceTitle, part.label), piece: pieceTitle });
      }
      refreshSaved();
      const marks = READS && owner ? { ownerId: owner, parts: bookSpans(inBook) } : undefined;
      // The note names every page of the book, so it can be built again from this device alone.
      const entries = parts.map(e => ('part' in e ? { part: { path: e.part.path, label: e.part.label }, pieceTitle: e.pieceTitle } : { tacet: true as const, pieceTitle: e.pieceTitle, composer: e.composer }));
      show(gen, { bytes: await book.save(), title, fileName: partFileName(c.title || 'Concert', bookWords({ scores: conducted.has(c.id) }).name), note: unkept ? NOT_KEPT : undefined, opener, spans: bookSpans(inBook), marks, pieces: numbered(pieceStarts(inBook), c.front?.rows),
        saveAll: c.saveAll, place: { kind, call: { id: c.id, title: c.title, type: c.type, front: c.front }, entries }, startPage: back?.page ?? (from === undefined ? undefined : starts[from]), startPlace: back?.place });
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

  async function openPart(part: { path: string; label: string; sha256?: string }, pieceTitle: string, at: Where, opener?: HTMLElement, back?: Back, set?: OnSet, still?: () => boolean): Promise<string | undefined> {
    const gen = ++openGen.current;
    // From inside the reader (`still`, SetlistRow in PartReader.tsx): the reader is asked before it is replaced, and says what
    // went wrong itself, since it covers this page.
    let bad: string | undefined;
    const fail = (text: string) => { if (still) bad = text; else setPartError({ text, at }); };
    const put = (r: Reading) => { if (!still || still()) show(gen, r); };
    const owner = marksOwner || (preview ? '' : back?.owner ?? '');
    const place = { kind: 'part' as const, path: part.path, label: part.label, pieceTitle };
    const startPage = back?.page, startPlace = back?.place;
    if (blockedParts.has(part.path)) { fail(HIRE_BLOCKED); return bad; }
    setPartError(null);
    setOpening(part.path);
    // The part's name first in the reader, so a phone never cuts it off.
    const title = `${part.label}, ${pieceTitle}`;
    const fileName = partFileName(pieceTitle, part.label);
    // With the device and browser (#part-open-device): when a part will not open for someone, the office can see on what.
    if (!preview) recordActivity('part.open', `${pieceTitle}: ${part.label} · ${thisDevice()}`);
    // The sha256 is the open copy's own, so marks made on a replaced copy are told apart.
    const marksOn = (sha256: string): ReaderMarks | undefined => (READS && owner ? { ownerId: owner, parts: wholePart(part.path, sha256, partWords(pieceTitle, part.label)) } : undefined);
    const spansOn = (sha256: string) => wholePart(part.path, sha256);
    try {
      const kept = uid ? await getPart(uid, part.path).catch(() => undefined) : undefined;
      if (keptBlocked(kept)) { if (uid) await deletePart(uid, part.path).catch(() => {}); refreshSaved(); fail(HIRE_BLOCKED); return bad; }
      if (kept && !isUpdated(kept, part.sha256)) { put({ bytes: kept.bytes, title, fileName, opener, spans: spansOn(kept.sha256), marks: marksOn(kept.sha256), place, startPage, startPlace, set }); return bad; }
      try {
        const bytes = await download(part.path, part.label, pieceTitle, !!kept);
        // A full or private-mode disk still lets them read it now, and says so.
        let unkept = false;
        if (uid) await putPart(uid, { path: part.path, label: part.label, pieceTitle, bytes, rights: rightsByPath.get(part.path) }).catch(() => { unkept = true; });
        refreshSaved();
        const sha = await sha256Hex(bytes);
        put({ bytes, title, fileName, note: unkept ? NOT_KEPT : undefined, opener, spans: spansOn(sha), marks: marksOn(sha), place, startPage, startPlace, set });
      } catch (err) {
        if (err instanceof PartRefused) fail(err.message);
        else if (kept) {
          const note = err instanceof PartUnavailable
            ? 'Your saved copy. A newer one is up, but the Hub could not send it just now.'
            : 'Your saved copy. A newer one is up. Open it again with internet.';
          put({ bytes: kept.bytes, title, fileName, note, opener, spans: spansOn(kept.sha256), marks: marksOn(kept.sha256), place, startPage, startPlace, set });
        } else fail(err instanceof PartUnavailable ? err.message : PART_NO_SIGNAL);
      }
    } finally {
      setOpening('');
      setProgress(undefined);
    }
    return bad;
  }

  /** A score to study (#study-scores): asked of the Hub at every open and
   *  shown view only. Never kept on this device (no putPart), never noted for
   *  a resume, never handed over, so it ends with the player's call. */
  async function openScore(part: { path: string; label: string }, pieceTitle: string, at: Where, opener?: HTMLElement, composer?: string) {
    const gen = ++openGen.current;
    if (blockedParts.has(part.path)) { setPartError({ text: HIRE_BLOCKED, at }); return; }
    setPartError(null);
    setOpening(part.path);
    if (!preview) recordActivity('part.open', `${pieceTitle}: ${part.label} (view only) · ${thisDevice()}`);
    try {
      const bytes = await download(part.path, part.label, pieceTitle);
      show(gen, { bytes, title: `${part.label}, ${pieceTitle}`, fileName: partFileName(pieceTitle, part.label), opener, place: { kind: 'part', path: part.path, label: part.label, pieceTitle }, viewOnly: true, composer });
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
    const back = { page: was.page, place: was.place, owner: was.owner };
    if (was.what.kind === 'part') void openPart({ path: was.what.path, label: was.what.label }, was.what.pieceTitle, 'list', undefined, back);
    else void openBook(was.what.call, was.what.entries, 'list', undefined, was.what.kind, back);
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
    if (leaving.current) return; // one question at a time, however often Sign out is tapped while it is coming
    leaving.current = true;
    try {
      // Pictures on marks not yet in the Hub (#reader-pictures) are tried once more, and any still waiting are named.
      const waiting = READS ? await import('./markImages').then(m => m.picturesWaiting()).catch(() => 0) : 0;
      if (!(await ask(signOutQuestion(saved.length, waiting), 'Sign out'))) return;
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
    if (!uid || !(await ask(`Remove ${p.label}, ${p.pieceTitle}, from this device?`, 'Remove'))) return;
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
    // The reader's own file too, so the first part a player taps does not wait for it.
    if (READS) void import('./PartReader').catch(() => {});
    let on = true;
    void fetchAhead(() => on, setStoring);
    // A run that is cut short says so too, or its count would stay on the page.
    return () => { on = false; setStoring(null); };
  }, [uid, preview, listed, wantedKey, aheadRound]);
  // Their saved settings too, at every visit, and the marks once (`keepAhead`): with no signal in the hall, a part never read
  // takes no first bookmark or crop, and one read long ago would lose what another device added (#reader-crop). The parts on
  // this page, and all that is stored on this device: scores, older parts and their own library open with no signal too.
  const myPaths = myParts.flatMap(x => x.parts.map(part => part.path)).join('\n');
  useEffect(() => {
    if (!READS || !marksOwner || !uid || preview || !listed) return;
    let on = true, stop = () => {};
    const stored = (under?: string) => listParts(uid, under).then(l => l.map(p => p.path), () => []);
    void import('./markStore').then(({ keepAhead }) => {
      if (on) stop = keepAhead(marksOwner, async () => [...myPaths.split('\n').filter(Boolean), ...await stored(), ...await stored(LIBRARY)]);
    }).catch(() => {});
    return () => { on = false; stop(); };
  }, [marksOwner, uid, preview, listed, myPaths]);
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

  const chip: React.CSSProperties = { fontSize: 'var(--m-13)', fontWeight: 800, padding: '1px 6px', borderRadius: 999, marginLeft: 6 };
  const quietChip: React.CSSProperties = { ...chip, display: 'inline-block', padding: '2px 9px 3px', border: '1px solid var(--dir-border)', color: 'var(--dir-text-muted)' };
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
  /** A principal's own panel in the reader (#principal-reader): the desks of the concert whose book is open, or of the
   *  concerts the open part's piece is on, never a view-only score, never in the Player view (desksFor has none there).
   *  Its pieces: every piece on those concerts with a chair of the section, in concert order. */
  const principalOptions = useMemo(() => {
    if (!reading || reading.viewOnly) return [];
    const place = reading.place;
    const piece = place.kind === 'part' ? pieces.find(p => p.memberParts?.some(m => m.path === place.path)) : undefined;
    const desks = place.kind === 'part' ? (piece ? desksFor(piece) : [])
      : (preview ? [] : view?.sections ?? []).filter(d => d.eventId === place.call.id);
    const out: { piece: RepertoirePiece; desks: MemberSection[] }[] = [];
    for (const d of desks) {
      const e = events.find(x => x.id === d.eventId);
      for (const p of e ? concertPieces(pieces, e) : []) {
        if (!sectionChairs(d.section, p.memberParts ?? []).length) continue;
        const had = out.find(o => o.piece.id === p.id);
        if (had) had.desks.push(d); else out.push({ piece: p, desks: [d] });
      }
    }
    return out;
  }, [reading, pieces, desksFor, preview, view, events]);
  const principalPanel = principalOptions.length ? (path: string | undefined) => {
    const at = path ?? (reading?.place.kind === 'part' ? reading.place.path : undefined);
    const start = at ? pieces.find(p => p.memberParts?.some(m => m.path === at))?.id : undefined;
    return <PrincipalPanel key={start ?? ''} options={principalOptions} start={start} when={deskWhen} onSave={assignChair} />;
  } : undefined;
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
  /** The rehearsals this person conducts (#rehearsal-panel): theirs are the order and the players, one tap away in the
   *  reader. From every call, not `calls`: a rehearsal that runs over its end is still the one they are in. */
  const podium = useMemo(() => allCalls.filter(e => e.podium && isRehearsal(e)), [allCalls]);
  // Asked for as a score opens, so the players are there when the hall has no signal.
  const askAt = reading && !preview ? rehearsalNow(podium, today, nowAt)?.id : undefined;
  useEffect(() => { if (askAt) void askPlayers('memberPart', askAt).catch(() => {}); }, [askAt]);
  const rehearsalPanel = preview ? (rowOf: RowOf) => <Suspense fallback={null}><OfficeRehearsal rowOf={rowOf} /></Suspense>
    : podium.length ? (rowOf: RowOf) => <Suspense fallback={null}><RehearsalPanel services={podium} concerts={allCalls.filter(e => e.type === 'Concert' && !isCancelled(e))} pieces={pieces} rowOf={rowOf} fetchPeople={id => askPlayers('memberPart', id)} /></Suspense>
    : undefined;
  // The player's requests (#member-requests): the Requests section lists them.
  const mine = useMyRequests(personnelId, person?.name ?? name);
  /** On a call: "Excused" when the roll marks them Excused from it (memberHome's
   *  `excused`). Time off is not asked from the page any more (Grant, 2026-12-19). */
  const timeOffBit = (e: CalendarEvent) =>
    view?.excused?.includes(e.id) ? <span className="dir-contract-pill Signed">Excused</span> : null;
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
    aim(at, () => at.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' }));
    at.setAttribute('tabindex', '-1'); // keyboard and screen readers carry on from the row
    at.focus({ preventScroll: true });
  }
  // The office's posts (#office-posts): for everyone, or an orchestra this
  // player is in, as the public site shows them (visibleAnnouncements), in
  // Home's order (urgent, then pinned). They lead the page, as Announcements.
  // Two, then the rest one tap away. Once the calls are known, so an
  // orchestra's post does not pop in under the first two.
  const { announcements, loading: postsLoading } = useAnnouncements();
  // The top of the page is drawn in one go, or a post that answers late pushes down what is being read.
  const settled = callsReady && !postsLoading;
  const posts = useMemo(() => (callsReady
    ? homeAnnouncementOrder(visibleAnnouncements(announcements, today, playerEnsembleIds(person, contracts, calls), tick))
    : []), [callsReady, announcements, today, person, contracts, calls, tick]);
  const [allPosts, setAllPosts] = useState(false);
  const [moreCalls, setMoreCalls] = useState(false);
  const zone = zoneName(ORG.timezone);
  // A contract waiting for "I accept" is the last section: the top says so.
  const toSign = contracts.some(c => c.status === 'Sent' && !!c.termsText?.trim());
  // The Home Screen steps sit under the Next rehearsal; once hidden, the
  // footer brings them back.
  const [coachHidden, setCoachHidden] = useState(coachDismissed);
  function showCoach() {
    setCoachDismissed(false);
    setCoachHidden(false);
    requestAnimationFrame(() => document.getElementById('m-install')?.scrollIntoView({ block: 'center' }));
  }
  // "Show me how" is about the Home Screen icon, whose steps are folded on that card: they open.
  function showHome() {
    showCoach();
    requestAnimationFrame(() => {
      const steps = document.getElementById('m-home');
      const fold = steps?.closest('details');
      if (fold) fold.open = true;
      steps?.scrollIntoView({ block: 'center' });
    });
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
  // Under them the part's two dates (#part-dates), one to a line. `tick`: say "On this device" (someMissing).
  const pill = { ...chip, marginLeft: 0, background: 'var(--member-warn)', color: 'var(--member-warn-ink)' };
  const ownLine = { flexBasis: '100%' };
  const datesOf = (part: { path: string; sha256?: string; changedAt?: number }) => partDates(part, keptByPath.get(part.path), openedLog?.uid === uid ? openedLog : null);
  const partChips = (part: { path: string; label: string; sha256?: string; changedAt?: number; assigned: boolean; bowing: boolean }, usual: boolean, tick: boolean) => {
    const { updated, opened, isNew } = datesOf(part);
    const kept = keptByPath.get(part.path);
    return (
      <>
        {part.assigned && <span className="dir-line-tag">Assigned for this concert</span>}
        {/* A book to mark, not to play: the concertmaster's string books, and a principal's other books of the section they lead. */}
        {part.bowing && <span className="dir-line-tag">{isStringBook(part) ? 'For bowing' : 'For your section'}</span>}
        {usual && <span className="dir-line-tag">Your usual part</span>}
        {tick && kept && !isUpdated(kept, part.sha256) && <span className="dir-line-tag" title="Stored and checked on this device: it opens with no internet"><Check size={11} aria-hidden /> On this device</span>}
        {updated && <span style={ownLine}>{isNew ? <span style={pill}>{updated}</span> : updated}</span>}
        {opened && <span style={ownLine}>{opened}</span>}
      </>
    );
  };
  // What a whole book holds before it opens (#concert-book): each part, and whether this device keeps a current copy.
  const keptState = (p: { path: string; sha256?: string }) => {
    const k = keptByPath.get(p.path);
    return !k ? 'missing' as const : isUpdated(k, p.sha256) ? 'updated' as const : 'saved' as const;
  };
  const rowsOf = (entries: BookEntry<{ path: string; label: string; sha256?: string }>[]) => bookRows(entries, keptState);
  /** "On this device" beside a part only while some of its concert's are missing: once all are here, one line above says so for every one (#part-dates). */
  const someMissing = (entries: Parameters<typeof rowsOf>[0] = []) => rowsOf(entries).some(r => r.state === 'missing' || r.state === 'updated');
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
          ) : tick ? <span style={{ ...quietChip, display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 0 }} title="Stored and checked on this device: they open with no internet"><Check size={11} aria-hidden /> {parts.length === 1 ? 'Your part is' : `All ${parts.length} parts are`} on this device</span> : null}
        {note && <p role="alert" className="dir-member-error" style={{ marginTop: 8 }}>{note}</p>}
        {missing > 0 && !run && homeFirst && (
          <p style={{ ...muted, marginTop: 6 }}>
            On an iPhone or iPad, put the Hub on your Home Screen first and download there: parts stored in a Safari tab do not come along.{' '}
            {!coachHidden && <button type="button" className="dir-link-btn" onClick={showHome}>Show me how</button>}
          </p>
        )}
      </div>
    );
  };
  /** A concert's whole program for the reader's Setlist (#reader-setlist), so a part opened from it can go to the next
   *  piece's part without closing: each piece's first part of theirs (pieceState's answer when there is none). */
  const setOf = (concertId: string | undefined, at: Where): OnSet | undefined => {
    const c = concertId ? events.find(e => e.id === concertId) : undefined;
    const list = c ? concertPieces(pieces, c) : [];
    if (!list.length || !c) return undefined;
    let n = 0;
    return {
      at,
      rows: list.map(p => {
        const mine = playing(partsOn(p, [c]));
        const state = pieceState(p, mine.length);
        return { no: p.tacet ? 0 : ++n, title: p.title, by: p.composer, composer: p.composer, mark: p.tacet ? 'Tacet' : state === 'parts' ? undefined : PIECE_MARK[state], mine };
      }),
    };
  };
  /** One piece in My parts: its name, and what is mine on it (pieceState's answer, never "tacet"), folded until tapped.
   *  Open: my part(s), the score to study, a book I bow or mark, and its notes for players. */
  const pieceRow = (piece: RepertoirePiece, parts: ReturnType<typeof partsOn>, scores: { path: string; label: string }[], id?: string, concertId?: string, tick = true) => {
    // A part change on this piece: the player's other part is the usual one.
    const changed = parts.some(x => x.assigned);
    // Books they only bow are not a part of theirs (#concertmaster).
    const mine = playing(parts);
    const state = pieceState(piece, mine.length);
    // Saved on the phone: only the checked list's word (listCheckedParts), never a download run's.
    const kept = mine.map(keptState);
    // Folded (#part-dates): what changed since they opened it, else one part's two dates, else the newest of several.
    const dates = mine.map(p => ({ ...datesOf(p), at: p.changedAt ?? 0 })).sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.at - a.at);
    const top = dates[0];
    const topOpened = dates.length === 1 ? top.opened : undefined;
    const desks = desksFor(piece).filter(d => !concertId || d.eventId === concertId);
    const what = (
      <span className="dir-line-text">
        <span className="dir-line-name">{piece.title}</span>
        {piece.composer && <span className="dir-member-piece-by">{piece.composer}</span>}
        <span className="dir-line-meta">
          {state !== 'parts' ? <span className="dir-line-tag">{PIECE_MARK[state]}</span>
            : <>
              {top.isNew ? <><span style={pill}>{top.updated}</span>{topOpened && <span style={ownLine}>{topOpened}</span>}</>
                : (top.updated || topOpened) && <span>{[top.updated, topOpened].filter(Boolean).join('\u00a0· ')}</span>}
              {tick && kept.every(k => k === 'saved') && <span className="dir-line-tag" title="Stored and checked on this device: it opens with no internet"><Check size={11} aria-hidden /> On this device</span>}
            </>}
        </span>
      </span>
    );
    // Nothing under it but the same words again: a plain row, with no arrow to tap.
    if (state === 'unposted' && !parts.length && !scores.length) return <li key={piece.id} id={id} className="dir-member-piece"><div className="dir-member-piece-plain">{what}</div></li>;
    return (
      <li key={piece.id} id={id} className="dir-member-piece">
        <details>
          <summary>
            {what}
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
                  {/* Player view, for those who may: the part's name is put right here too (#part-rename). Never on a player's own page. */}
                  <li className={preview && staff?.seat ? 'dir-posted-part' : undefined}>
                    <button className="dir-line-item" onClick={e => { void openPart(part, piece.title, 'list', e.currentTarget, undefined, setOf(concertId, 'list')); }} disabled={opening === part.path}>
                      <FileMusic aria-hidden />
                      <span className="dir-line-text">
                        <span className="dir-line-name">{opening === part.path ? openingLabel(progress) : part.label}</span>
                        <span className="dir-line-meta">{part.chair && <span className="dir-member-chair">You play {part.chair}</span>}{partChips(part, changed && !part.assigned && !part.bowing && !part.also, tick)}</span>
                      </span>
                      <ChevronRight className="dir-line-go" aria-hidden />
                    </button>
                    {preview && staff?.seat && <Suspense fallback={null}><RenamePart path={part.path} label={part.label} /></Suspense>}
                  </li>
                </Fragment>
              ))}
              {/* The score, to read here only (#study-scores): never saved, printed or shared. */}
              {scores.map(score => (
                <li key={score.path}>
                  <button className="dir-line-item" onClick={e => { void openScore(score, piece.title, 'list', e.currentTarget, piece.composer); }} disabled={opening === score.path}>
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
            <SectionChairs piece={piece} desks={desks} when={deskWhen} onSave={assignChair} />
            {/* Nothing under the parts but what a player plays from (Grant, 2026-12-19: "No one needs to know any of that
                stuff"): no piece notes and no Share here. The notes stay on the piece's public page. */}
          </div>
        </details>
      </li>
    );
  };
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
  // the top (Announcements, the rehearsal, Coming up), then Music, Office,
  // Contract and pay, My profile, This device.
  const sections = [
    // First, as on the page (Grant, 2026-12-19: "An announcement needs everyone's attention immediately").
    { id: 'm-news', label: 'Announcements', Icon: Megaphone, on: posts.length > 0, group: '' },
    { id: 'm-next', label: 'Next rehearsal', Icon: CalendarClock, on: true, group: '' },
    { id: 'm-calls', label: 'Coming up', Icon: CalendarDays, on: after.length > 0, group: '' },
    { id: 'm-parts', label: 'My parts', Icon: Music, on: true, group: 'Music' },
    { id: 'm-library', label: 'My library', Icon: LibraryIcon, on: LIBRARY_SHOWN && !!libraryOwner, group: 'Music' },
    // As their sections: Messages shows in Musician view too (a note there). It holds its place while the page loads: the phone's
    // strip would take a second line as it came.
    { id: 'm-office', label: 'Messages', Icon: MessageCircle, on: !!preview || (!view && !error) || (!!view && !!personnelId), group: 'Office' },
    { id: 'm-requests', label: 'Requests', Icon: Inbox, on: !!view && !!personnelId, group: 'Office' },
    { id: 'm-forms', label: 'Forms', Icon: ClipboardList, on: forms.length > 0, group: 'Office' },
    { id: 'm-pay', label: 'Contract and pay', Icon: ClipboardSignature, on: true, group: 'Contract and pay' },
    { id: 'm-profile', label: 'My profile', Icon: UserRound, on: !!view && !!personnelId, group: 'My profile' },
    // As its section: never in Musician view (#player-push).
    { id: 'm-alerts', label: 'Alerts', Icon: Bell, on: !preview && !!view && !!personnelId, group: 'This device' },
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
  const landed = settled;
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(false); // a tap on the menu holds its answer until the player scrolls by hand
  const [here, setHere] = useState(''); // '' until the player scrolls or taps: the first section is lit
  const litId = here || sections[0].id;

  // The section under the menu: the last heading past the middle of the page,
  // or the last section once the page is at its end (a short one never reaches it).
  function spy() {
    const box = scroller.current;
    if (!box) return;
    const line = box.getBoundingClientRect().top + box.clientHeight / 2;
    let id = sections[0].id, at: number | undefined;
    for (const s of sections) {
      const top = document.getElementById(s.id)?.getBoundingClientRect().top;
      if (top !== undefined && top <= line) { id = s.id; at = top; }
    }
    if (!preview) noteLeftAt(id, at);
    if (pinned.current) return;
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 4) id = sections[sections.length - 1].id;
    setHere(id);
  }

  const aiming = useRef<(() => void) | null>(null); // stops the re-aim
  /** Goes there, and again each time the page's height changes, until the player scrolls by hand or 3 s pass. The page can
   *  still grow above the place meanwhile (the phone steps' pictures load as they pass), which left a chip's first tap on
   *  an iPhone far short of its section (Dec 2026). */
  function aim(place: Element, again: () => void, go = again) {
    // A panel still rising into place (liquidArrive) stands 24px low. Aimed at there, it then settled under the menu strip.
    const rest = () => place.closest('section')?.getAnimations().forEach(a => a.cancel());
    rest();
    go();
    aiming.current?.();
    const main = place.closest('main');
    if (!main || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => { rest(); again(); });
    const stop = () => { watch.disconnect(); window.clearTimeout(timer); if (aiming.current === stop) aiming.current = null; };
    const timer = window.setTimeout(stop, 3000);
    watch.observe(main);
    aiming.current = stop;
  }
  function jump(e: React.MouseEvent, id: string) {
    e.preventDefault(); // no #hash: Back stays Back on a Home Screen app
    goTo(id);
  }
  function goTo(id: string) {
    const heading = document.getElementById(id);
    if (!heading) return;
    pinned.current = true;
    setHere(id);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target = heading.closest('section') ?? heading;
    const go = () => target.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    aim(target, () => { if (pinned.current) go(); }, go);
    heading.setAttribute('tabindex', '-1'); // keyboard and screen readers carry on from the section
    heading.focus({ preventScroll: true });
  }
  const byHand = () => { pinned.current = false; backTo.current = undefined; aiming.current?.(); };

  // A link to a place on this page (#player-links, src/shared/playerLinks.ts):
  // an office post's "/director#m-parts", a piece's row, or the post a phone
  // alert was about (#m-ann-<id>, #announce-push). Once the place is
  // drawn, go there, then drop the hash so Back stays Back. Tried for a few
  // seconds while the page fills in; a place this player has none of is dropped.
  const { hash, search } = useLocation();
  const navigate = useNavigate();
  // Back from an event's page lands where the player left: again once the parts are in, unless they have scrolled.
  const back = useNavigationType() === 'POP';
  const [from] = useState(() => (!preview && back && !hash ? leftAt : undefined));
  const backTo = useRef(from);
  // A place is for the visit right after it: one that came by a link starts at the top, and so does Back to it unless they scroll.
  useEffect(() => { if (!preview && !from) noteLeftAt(''); }, [preview, from]);
  // On the way back the panels do not rise: standing 24px low, each put the place found 24px out.
  useEffect(() => { if (landed && !from && shell.current) liquidArrive(shell.current); }, [landed, from]);
  useLayoutEffect(() => {
    const to = backTo.current, place = to && document.getElementById(to.id);
    if (settled && place) aim(place, () => {
      const top = document.getElementById(to.id)?.getBoundingClientRect().top;
      if (top !== undefined && scroller.current) scroller.current.scrollTop += top - to.top;
    });
    if (partsReady) backTo.current = undefined;
  }, [settled, partsReady]);
  const arrive = useEffectEvent((id: string) => {
    if (!document.getElementById(id)) {
      // An alert's post under "Show N more" (#announce-push): show them all, and the next try finds it.
      if (posts.some(a => `m-ann-${a.id}` === id)) setAllPosts(true);
      return false;
    }
    if (/^m-(piece|ann)-/.test(id)) showRow(id); else goTo(id);
    return true;
  });
  useEffect(() => {
    const id = playerHashTarget(hash);
    if (!id || !menuReady) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      if (arrive(id) || ++tries >= 20) {
        window.clearInterval(timer);
        navigate({ search, hash: '' }, { replace: true });
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [hash, search, menuReady, navigate]);

  // In the office's Player view this page sits in a box that scrolls, and an iPhone crops a full-screen reader to that
  // box (#phone-office), so there it opens from <body>, as the office's own two doors open it.
  if (reading && homeTool) setHomeTool(null);
  const overPage = (reader: ReactNode) => preview
    ? createPortal(<div className="dir-app dir-member" data-dir-theme={systemDark ? 'dark' : undefined} style={{ display: 'contents' }}>{reader}</div>, document.body)
    : reader;

  /** The part the reader has open, and the way to another of theirs from it (#reader-setlist, #reader-title). */
  const openPath = reading?.place.kind === 'part' ? reading.place.path : '';
  const isOpen = (mine: readonly { path: string }[]) => mine.some(p => p.path === openPath);
  const openOf = (part: SetPiece['mine'][number] | undefined, title: string) => part && ((still: () => boolean) => openPart(part, title, reading!.set!.at, reading!.opener, undefined, reading!.set, still));
  /** The piece on the page. A section's book is no part of theirs (`mine`), so it goes by the piece's name, and their own part still opens. */
  const isHere = (r: SetPiece) => isOpen(r.mine) || (reading?.place.kind === 'part' && reading.place.pieceTitle === r.title);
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
            <div className="dir-header-sub">{keepTimes([person?.concertmaster ? 'Concertmaster' : '', person ? chairLine(person) : ''].filter(Boolean).join(' · ')) || (name ? '' : ORG.orgShortName)}</div>
          </div>
        </div>
        <div className="dir-member-header-acts">
          <TextSizeButton />
          {/* Player view has its own way back, on the bar above this page. */}
          {!preview && (
            <button className="dir-header-icon-btn dir-member-signout" onClick={leave} aria-label="Sign out">
              <LogOut size={18} aria-hidden /> <span>Sign out</span>
            </button>
          )}
        </div>
      </header>

      <div className="dir-content" ref={scroller} inert={!!reading} onScroll={spy} onWheel={byHand} onPointerDown={byHand} onKeyDown={byHand}>
        <div className="dir-member-layout">
          <nav ref={stripHeight} className="dir-member-nav no-print" aria-label="On this page" aria-busy={!menuReady}>
            {menuGroups.map(({ name, items }) => (
              <div key={name || 'now'} className="dir-member-nav-group">
                {name && items.length > 1 && <span className="dir-member-nav-label" aria-hidden="true">{name}</span>}
                {items.map(({ id, label, Icon }) => (
                  <a key={id} className={MENU_MAIN.includes(id) ? 'dir-member-nav-main' : undefined} href={`#${id}`} aria-current={litId === id ? 'location' : undefined} onClick={e => jump(e, id)}>
                    <Icon size={16} aria-hidden /> {label}
                  </a>
                ))}
              </div>
            ))}
            {/* Off this page: the members' calendar, news and documents. */}
            {!preview && (
              <Link to="/" className="dir-member-nav-out">
                <CalendarDays size={16} aria-hidden /> Calendar and news
              </Link>
            )}
            {/* On a phone only (member.css, #short-menu): the rest of the page, in one list. */}
            <Pick className="dir-member-nav-more" value="" aria-label="More of this page"
              aria-current={MENU_MAIN.includes(litId) ? undefined : 'location'}
              onChange={e => (e.target.value === '/' ? navigate('/') : goTo(e.target.value))}>
              <option value="" disabled hidden>More</option>
              {sections.filter(s => !MENU_MAIN.includes(s.id)).map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              {!preview && <option value="/">Calendar and news</option>}
            </Pick>
          </nav>

          <main className="dir-member-main">
            {/* Until the calls and the posts are known, one placeholder holds the top of the page. */}
            {!settled && !error && (
              <div id="m-next" className="dir-member-skel" role="status" aria-label="Loading your details">
                <div style={{ width: '75%', height: 28 }} /><div style={{ width: '55%' }} /><div style={{ width: '90%' }} /><div style={{ width: '40%' }} />
              </div>
            )}
            {/* ── Announcements (#office-posts): the office's posts lead the page (Grant, 2026-12-19: "An
                 announcement needs everyone's attention immediately. It goes at the top, in the section called
                 Announcements."). Urgent first; two, then "Show N more"; nothing at all when there are none. ── */}
            {posts.length > 0 && (
              <section className="dir-member-news" aria-labelledby="m-news">
                <h2 id="m-news"><Megaphone size={16} aria-hidden /> Announcements</h2>
                {(allPosts ? posts : posts.slice(0, 2)).map(a => {
                  const files = [...announcementPictures(a), ...announcementDownloads(a)];
                  return (
                    <div key={a.id} id={`m-ann-${a.id}`} className={a.priority === 'urgent' ? 'dir-member-row dir-member-post-urgent' : 'dir-member-row'}>
                      <div>
                        <div className="dir-member-row-title">
                          {a.title} <PostMark priority={a.priority} />
                          {forSections(a) && <span style={quietChip}>{forSections(a)}</span>}
                        </div>
                        <PostText text={a.body} className="dir-member-post-body" />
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
                        <div className="dir-member-post-foot">
                          <span>{fmtMonthDay(new Date(a.publishAt ?? a.createdAt))}</span>
                          {!preview && <ShareButton url={shareUrl(`/announcements#ann-${a.id}`)} title={a.title} />}
                        </div>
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

            {settled && tour.intro}
            {error && (
              <div role="alert" className="dir-member-error dir-member-error-box">
                <p>{error} {ended ? 'If that is a mistake' : 'If it keeps happening'}, email <a href={`mailto:${ORG.contactEmail}`}><EmailText>{ORG.contactEmail}</EmailText></a>.</p>
                {!ended && <button className="dir-tool-btn" onClick={reload}>Try again</button>}
              </div>
            )}

            {/* ── Next rehearsal (Grant, 2026-12-19: "We don't really call it a next call. We just call it a
                 rehearsal."): when and where, and the music to rehearse as plain words. Nothing in it opens a
                 part, a book or the reader: parts open only from My parts. ── */}
            {(settled || error) && <section className="dir-member-rehearsal" aria-labelledby="m-next">
              <h2 id="m-next"><CalendarClock size={16} aria-hidden /> Next rehearsal</h2>
              {/* A cancelled call before the rehearsal leads it, struck through. */}
              {callsReady && ahead.map(e => (
                <div key={e.id} className="dir-member-row" role="note">
                  <div>
                    <div className="dir-member-row-title"><s>{e.title || e.type}</s><CallMarks e={e} /></div>
                    <div style={muted}>{e.date === today ? 'Today' : shortDay(e.date)}{callTimes(e) ? keepTimes(` · ${callTimes(e)}`) : ''}</div>
                  </div>
                </div>
              ))}
              {!callsReady ? null : !rehearsal ? (
                <p style={muted}>No rehearsals coming up for you.{after.length ? ' Your other calls are under Coming up.' : ''} To reach the office, use Messages below.</p>
              ) : (
                <>
                  <p className="dir-member-rehearsal-title">{rehearsal.title || rehearsal.type}<CallMarks e={rehearsal} /></p>
                  {/* The day, and under it each time whole: a line breaks between them, never inside "7:30 PM". */}
                  <p className="dir-member-rehearsal-when">
                    {/* "December 19" stays together: at Largest the day wrapped to "19" alone. */}
                    <span style={{ display: 'block' }}>{dayLabel(rehearsal.date).replace(/ (\d{1,2})$/, '\u00a0$1')}</span>
                    {callTimes(rehearsal).split(' · ').filter(Boolean).map((t, i, all) => (
                      <Fragment key={t}>{i ? ' ' : ''}<span className="dir-member-nowrap">{t}{i < all.length - 1 ? '\u00a0·' : zone ? ` ${zone}` : ''}</span></Fragment>
                    ))}
                  </p>
                  {/* Excused first: a player who is not coming need not read on. */}
                  {timeOffBit(rehearsal) && <p className="dir-member-rehearsal-timeoff">{timeOffBit(rehearsal)}</p>}
                  {(rehearsal.location || rehearsal.venueAddress?.trim() || rehearsal.dress) && (
                    <div className="dir-member-rehearsal-facts">
                      {(rehearsal.location || rehearsal.venueAddress?.trim()) && (
                        <span><MapPin size={14} aria-hidden /> {[rehearsal.location, rehearsal.venueAddress?.trim()].filter(Boolean).join(', ')}</span>
                      )}
                      {rehearsal.venueAddress?.trim() && (
                        <a href={`https://maps.google.com/?q=${encodeURIComponent(rehearsal.venueAddress.trim())}`} target="_blank" rel="noreferrer">Open in Maps</a>
                      )}
                      {rehearsal.dress && <span>Dress: {rehearsal.dress}</span>}
                    </div>
                  )}
                  {/* The music to rehearse, as words only (rehearsalPieces): its own order, else the concert's program. */}
                  {rehearsalMusic && (
                    <div className="dir-member-rehearsal-music">
                      <p>{rehearsalMusic.from ? `To rehearse, from the ${rehearsalMusic.from.title || 'concert'} program:` : 'To rehearse, in rehearsal order:'}</p>
                      <ol aria-label="Music to rehearse">
                        {rehearsalMusic.list.map(p => <li key={p.id}>{p.title}{p.composer && <span>, {p.composer}</span>}</li>)}
                      </ol>
                    </div>
                  )}
                  <div className="dir-member-rehearsal-extra">
                    {rehearsal.notes && <div className="dir-member-rehearsal-notes"><ClampedText lines={2} moreLabel="More" lessLabel="Less"><NotesText text={rehearsal.notes} /></ClampedText></div>}
                    {ORG.dayOfPhone && (
                      <p className="dir-member-rehearsal-call">
                        <Phone size={14} aria-hidden /> Running late or can't make it on the day? Call {ORG.dayOfPhone.name}:{' '}
                        <a href={`tel:${ORG.dayOfPhone.phone.replace(/[^\d+]/g, '')}`}>{ORG.dayOfPhone.phone}</a>
                      </p>
                    )}
                    {/* The rehearsal's own page, in the app (#next-details). */}
                    {!preview && <p className="dir-member-more"><Link to={`/event/${rehearsal.id}`}>Details</Link> <ShareButton url={shareUrl(`/event/${rehearsal.id}`)} title={rehearsal.title || 'Rehearsal'} /></p>}
                    {/* With nothing under Coming up, the calendar link stays here (Coming up holds it otherwise). */}
                    {!preview && after.length === 0 && <p className="dir-member-more"><CalendarSync first="calls" className="dir-btn dir-btn-ghost" /> <Link to="/calendar">Full calendar</Link></p>}
                  </div>
                </>
              )}
            </section>}

            {/* ── To do (#player-todo): what needs the player, one button each ── */}
            <PlayerTodo toSign={toSign} forms={forms}
              personnelId={!preview && view ? personnelId : ''} jump={jump} day={shortDay}
              formTo={formPath} />

            {/* Under the Next rehearsal, so it is the first thing a phone shows. */}
            {!preview && !coachHidden && <InstallCoach onHide={() => setCoachHidden(true)} />}

            {/* ── Coming up: every coming call, the Next rehearsal first and concerts included (callPlan) ── */}
            {after.length > 0 && (
              <section className="dir-member-calls" aria-labelledby="m-calls">
                <h2 id="m-calls"><CalendarDays size={16} aria-hidden /> Coming up</h2>
                <ul className="dir-member-list" aria-label="After that">
                  {(moreCalls ? after : after.slice(0, 5)).map(e => (
                    <li key={e.id} className="dir-member-row">
                      <Link className="dir-member-after" to={`/event/${e.id}`}>
                        <span className="dir-member-row-title">{isCancelled(e) ? <s>{e.title || e.type}</s> : e.title || e.type}<CallMarks e={e} /></span>
                        <span style={muted}>{keepTimes([shortDay(e.date), callTimes(e), e.location].filter(Boolean).join(' · '))}</span>
                      </Link>
                      {timeOffBit(e)}
                    </li>
                  ))}
                </ul>
                {after.length > 5 && (
                  <button type="button" className="dir-tool-btn" aria-expanded={moreCalls} onClick={() => setMoreCalls(v => !v)}>
                    {moreCalls ? 'Show fewer' : `Show ${after.length - 5} more`}
                  </button>
                )}
                {!preview && <p className="dir-member-more"><CalendarSync first="calls" className="dir-btn dir-btn-ghost" /> <Link to="/calendar">Full calendar</Link></p>}
              </section>
            )}

            {/* ══ Music: my parts, the program, my library ══ */}
            <div className="dir-member-group">
            <h2 className="dir-member-group-title" id="g-music">Music</h2>
            {/* A part shuts it: the reader has its own. */}
            {READS && !__ORG_STANDALONE__ && <p className="dir-member-more">
              <button type="button" className="dir-btn dir-btn-ghost" onClick={() => setHomeTool('metro')}><Timer size={16} aria-hidden /> Metronome</button>
              <button type="button" className="dir-btn dir-btn-ghost" onClick={() => setHomeTool('tuner')}><AudioLines size={16} aria-hidden /> Tuner</button>
            </p>}

            {/* ── My parts: one list per concert (Grant, 2026-12-19: "Just put it all under the concert order") ── */}
            <section aria-labelledby="m-parts">
              <h3 id="m-parts"><Music size={16} aria-hidden /> My parts</h3>
              {!partsReady ? null : myParts.length === 0 && savedOnly.length === 0 ? (
                <p style={muted}>No parts are up for your chair yet. The office posts them here when they are ready.</p>
              ) : (
                <>
                  {/* Each coming concert, in date order: its whole book at the TOP, then every piece in concert order. */}
                  {music.sections.map(({ concert, list, book }) => (
                    <article key={concert.id} className="dir-member-concert" aria-labelledby={`m-concert-${concert.id}`}>
                      <h4 id={`m-concert-${concert.id}`} className="dir-member-concert-title">
                        <span>{concert.title || 'Concert'}</span><span className="dir-member-concert-day">{shortDay(concert.date)}</span>
                      </h4>
                      {leadOn(concert.id) && <p className="dir-member-concert-lead">You are principal, {leadOn(concert.id)}</p>}
                      {book && (
                        <BookButton words={bookWords({ scores: conducted.has(concert.id) })} rows={rowsOf(book.parts)} busy={opening === `book:${concert.id}`}
                          onOpen={el => { void openBook({ ...concert, front: frontOf(concert) }, book.parts, 'list', el, 'book'); }} />
                      )}
                      {book && concertDownload(concert, book.parts, true)}
                      {book && saves && rowsOf(book.parts).filter(r => r.state !== 'tacet').length > 1 && (
                        <button type="button" className="dir-tool-btn dir-member-saveall" disabled={opening === `save:${concert.id}`}
                          onClick={e => { void openBook({ ...concert, front: frontOf(concert), saveAll: true }, book.parts, 'list', e.currentTarget); }}>
                          <Download size={16} aria-hidden /> {bookWords({ scores: conducted.has(concert.id) })[opening === `save:${concert.id}` ? 'busy' : 'save']}
                        </button>
                      )}
                      <ol className="dir-member-pieces" role="list" aria-label={`${concert.title || 'Concert'}, in concert order`}>
                        {list.map(p => pieceRow(p, partsOn(p, [concert]), studyScores(p, [concert]), music.rowIds.get(`${concert.id}|${p.id}`), concert.id, someMissing(book?.parts)))}
                      </ol>
                      {!preview && <ShareButton url={shareUrl(`/event/${concert.id}`)} title={concert.title || 'Concert'} />}
                    </article>
                  ))}
                  {/* Music on no coming concert's program (a rehearsal's own pieces). */}
                  {music.other.length > 0 && (
                    <article className="dir-member-concert" aria-labelledby="m-concert-other">
                      <h4 id="m-concert-other" className="dir-member-concert-title"><span>{music.sections.length ? 'Other music' : 'Your music'}</span></h4>
                      <ol className="dir-member-pieces" role="list" aria-label="Other music">
                        {music.other.map(({ piece, parts, scores }) => pieceRow(piece, parts, scores, music.rowIds.get(`|${piece.id}`)))}
                      </ol>
                    </article>
                  )}
                </>
              )}
              {/* Copies this device still keeps of parts no coming call lists: folded, to open or to remove. */}
              {savedOnly.length > 0 && (
                <details className="dir-member-older">
                  <summary>Older parts kept on this device ({savedOnly.length})</summary>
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
              {storing && !fetching && <p role="status" style={muted}>Storing your parts on this device: {storing.done} of {storing.total}. Keep the Hub open.</p>}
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

            {/* ══ Office: my messages, my requests, its forms (its posts lead the page, as Announcements) ══ */}
            <div className="dir-member-group">
            <h2 className="dir-member-group-title" id="g-office">Office</h2>

            {/* ── Messages from the office, and my section's chat link (#messages) ── */}
            {preview ? (
              <section aria-labelledby="m-office">
                <h3 id="m-office"><MessageCircle size={16} aria-hidden /> Messages</h3>
                <p style={muted}>Messages and section chats are not shown in Player view, so looking here never marks a player's messages as read.</p>
              </section>
            ) : view && personnelId && (
              <MemberMessages personnelId={personnelId} sections={playerSections(person, view, calls.map(e => e.id))} mutedStyle={muted} toRequests={() => goTo('m-requests')} />
            )}

            {/* ── Sheet music and app-issue requests (#member-requests) ── */}
            {view && personnelId && (
              <MemberRequests mine={mine} calls={calls} pieces={pieces} preview={!!preview} mutedStyle={muted}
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
                    <Link className="dir-btn dir-btn-primary" to={formPath(f.id)}>Fill it in</Link>
                  </div>
                ))}
              </section>
            )}

            </div>

            {/* ══ Contract and pay: the group's heading is the section's ══ */}
            <div className="dir-member-group">
            <h2 id="m-pay" className="dir-member-group-title">Contract and pay</h2>
            <section aria-labelledby="m-pay">
              {!view || previewLoading ? null : contracts.length === 0 ? (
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
                        {/* The arrow only where a tap folds: a contract to sign is open already, and a tap goes to I accept. */}
                        {heading}{tap !== 'accept' && <ChevronDown className="dir-member-contract-go" size={18} aria-hidden />}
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
                        <summary>{[covers.length === 1 ? 'The call on this contract' : `The ${covers.length} calls on this contract`, coversNote].filter(Boolean).join('. ')}</summary>
                        {/* Each call opens its own page (as the Next rehearsal's Details); a cancelled one, and the staff Player view, stay text. */}
                        <ul className="dir-member-calls">{covers.map(e => <li key={e.id}>{preview || isCancelled(e) ? keepTimes(callLine(e)) : <Link to={`/event/${e.id}`}>{keepTimes(callLine(e))}</Link>}</li>)}</ul>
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
                        {acceptNote.text} If it keeps happening, email <a href={`mailto:${ORG.contactEmail}`}><EmailText>{ORG.contactEmail}</EmailText></a>.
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
                <p style={{ ...muted, marginTop: 10, overflowWrap: 'anywhere' }}>
                  <Wallet size="1em" aria-hidden style={{ verticalAlign: '-.14em', marginRight: 6 }} />We pay you by {PAY_METHOD_LABEL[view.contact.payMethod as keyof typeof PAY_METHOD_LABEL] ?? String(view.contact.payMethod)}
                  {view.contact.payHandle ? ` to ${String(view.contact.payHandle)}` : ''}. Not right? Change it in <a href="#m-profile" onClick={e => jump(e, 'm-profile')}>My profile</a>.
                </p>
              ) : null}
            </section>
            </div>

            {/* ══ My profile (#my-profile): their own email, phone, address and how they are paid; the group's heading is the section's ══ */}
            {view && personnelId && (
              <div className="dir-member-group">
                <h2 id="m-profile" className="dir-member-group-title">My profile</h2>
                <section aria-labelledby="m-profile">
                  <MemberProfile contact={view.contact as Partial<ProfileFields>} signInEmail={user.email ?? ''} preview={!!preview} mutedStyle={muted} onSave={saveProfile} />
                </section>
              </div>
            )}

            {/* ══ This device: alerts, and the Home Screen steps once hidden. Never in Musician view. ══ */}
            {!preview && view && personnelId && (
              <div className="dir-member-group">
                <h2 className="dir-member-group-title" id="g-phone">This device</h2>
                {/* ── Alerts on this device (#player-push): staff must not sign their own phone up as a player. ── */}
                <MemberAlerts personnelId={personnelId} mutedStyle={muted} onShowSteps={showHome} />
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
      {homeTool && !reading && overPage(<Suspense fallback={null}><HomeTools tool={homeTool} onClose={() => setHomeTool(null)} /></Suspense>)}
      {reading && overPage(
        <Suspense fallback={null}>
          <PartReader key={reading.place.kind === 'part' ? reading.place.path : `${reading.place.kind}:${reading.place.call.id}`} bytes={reading.bytes} title={reading.title} fileName={reading.fileName} note={reading.note} opener={reading.opener} marks={readerMarks} pieces={reading.pieces} saveAll={reading.saveAll}
            setlist={reading.set?.rows.map(({ mine, ...row }) => ({ ...row, here: isHere({ mine, ...row }), open: isOpen(mine) ? undefined : openOf(mine[0], row.title) }))}
            parts={reading.set?.rows.filter(isHere).flatMap(r => r.mine.map(p => ({ title: p.label, here: isOpen([p]), open: isOpen([p]) ? undefined : openOf(p, r.title) })))}
            {...(reading.viewOnly ? { viewOnly: true } : { scoreFor, principal: principalPanel })} rehearsal={rehearsalPanel}
            sounds={reading.viewOnly && marksOwner && reading.place.kind === 'part' ? { owner: marksOwner, path: reading.place.path, title: reading.place.pieceTitle, composer: reading.composer } : undefined}
            {...(uid && !reading.viewOnly ? { pageImages: (path: string, sha256: string, size: PageSize) => partPages(uid, path, sha256, size) } : {})}
            startPage={reading.startPage} startPlace={reading.startPlace} onTurned={(page, seen) => {
              if (!uid || reading.viewOnly) return;
              rememberOpen({ uid, what: reading.place, owner: reading.marks?.ownerId ?? '', page, place: seen });
              // In a book, only the part whose page is on screen counts as opened (#part-dates).
              const at = reading.spans && pageRef(reading.spans, page);
              if (at) notePartOpened(uid, at.path, at.sha256);
            }}
            onClose={() => { if (uid) { forgetOpen(); setOpenedLog(partsOpened(uid)); } setReading(null); }} />
        </Suspense>
      )}
    </div>
  );
}
