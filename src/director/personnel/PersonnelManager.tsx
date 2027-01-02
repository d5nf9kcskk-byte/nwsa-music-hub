import { LineBox } from '../../shared/LineBox';
import { Pick } from '../../shared/Pick';
import { EmailText } from '../../shared/EmailText';
import './personnel.css';
import { lazy, Suspense, useState, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { UserPlus, Users, FileText, ClipboardList, Upload, Share, ListFilter, Ellipsis, Sheet, CircleHelp } from 'lucide-react';
import { collection, deleteField, doc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { auth } from '../firebaseAuth';
import { noteQueued, trackWrite } from '../writeStatus';
import { useEnsembles } from '../hooks/useEnsembles';
import { useEvents } from '../hooks/useEvents';
import { useRepertoire } from '../hooks/useRepertoire';
import { usePersonnel } from '../hooks/usePersonnel';
import { usePersonnelContacts } from '../hooks/usePersonnelContacts';
import { useContracts } from '../hooks/useContracts';
import { useContractTemplates } from '../hooks/useContractTemplates';
import { usePayments } from '../hooks/usePayments';
import { useMemberEntries, CONFIRM_FIRST } from '../hooks/useMemberEntries';
import { useDirectors } from '../hooks/useDirectors';
import { useConcertPersonnel } from '../hooks/useConcertPersonnel';
import { currentDirectorName, currentDirectorRole, useCurrentDirector } from '../currentDirector';
import { editsPayroll, isHubOwner, runsTheOffice, readsPartFetches } from '../scopedRoles';
import { formatDate, todayStr } from '../utils';
import { byLastName, displayName, lastFirst, parseName } from '../../shared/personName';
import { normalizeText } from '../../shared/fuzzy';
import { PersonnelForm } from './PersonnelForm';
import { PlayerCard, type CardTab } from './PlayerCard';
import { ContractSheet } from './ContractSheet';
import { RecordHistory } from '../history/RecordHistory';
import { RecordOpened } from '../historyOut';
import { ContractForm, type ContractDraftData } from './ContractForm';
import { ContractTemplatesView } from './ContractTemplatesView';
import { ServiceAttendanceSheet } from './ServiceAttendanceSheet';
import { PersonnelImport } from './PersonnelImport';
import { PersonnelEmailBar } from './PersonnelEmailBar';
import { contractTotalCents, paidCents, formatCents, parseCentsInput, startingPayMethod, takesPayment } from './contractMoney';
import { needsAgreement } from './contractTerms';
import { calledIds, contractCovers, draftBlocksInvite, isRollMark } from './personnelOrder';
import { useServiceAttendance } from '../hooks/useServiceAttendance';
import { refusedCell, toLastFirst, joinName, nameRefusal } from './importPlan';
import { useFixtureWrites } from './fixtureWrites';
import { contractLabel, contractReadyLine, playerSeats, withPrincipals, withConcertChairs } from '../../shared/memberView';
import { PartsView } from './PartsView';
import { watchFetches } from '../member/markStore';
import { sectionCards, seatRows, fillLabel, isOpen, comesOff, nextSeat, rosterSeat, joinSeat, chairTakenLine, contractFor, usualFeeCents, usableEmail, invitable, inviteList, partsFor, concertPieces, contractReachNote, hasSetup, lastSetup, copiedSetup, rowStatus, rowNeeds, SHOW_EVERYONE, ORCHESTRA_PARTS, showChoices, orchestraPart, playerIs, shownSections, sheetSays, nameFound, viewCount, viewLine, countPeople, pickerYear, arranged, ARRANGE, type Arrange, type ArrangedCard, type PersonnelView, type ShowOnly, type RowStatus, type SectionCard } from './concertRoster';
import { PersonnelMenu, MenuGroup, MenuTick, MenuRound, MenuAction } from './PersonnelMenu';
import { TickAll } from './TickAll';
import { withTicks } from './ticks';
import { paperCalls } from './paperCalls';
import { emailToConfirm, staffContactPatch } from './emailFromSheet';
import { nextDoubleN, withCartage, withDoubling, doublingCents, type DoubleSeat } from './doubling';
import { partChangesFor } from './partAssignment';
import type { CalendarEvent, Contract, Payment, Personnel, PersonnelContact, SheetLink as SheetLinkDoc } from '../types';
import { PAY_METHODS } from '../types';
import { ORG } from '../../org';
import { QUIET_LEAD, quietWords } from '../../shared/sheetQuiet';
import { useMinuteTick } from '../hooks/useAnnouncements';
import { useDissolvedState } from '../../shared/hub2Dissolve';

const PersonnelReports = lazy(() => import('./PersonnelReports').then(m => ({ default: m.PersonnelReports })));

/**
 * The paid roster (#personnel), as an app (#aiso-personnel,
 * docs/aiso-personnel-screen.md). It opens on the next concert, laid out the
 * way the personnel manager's sheet is: one card per section, in the sheet's
 * order, with "seated/needed". Tap a name for the player's card; every field
 * there saves itself. "+ Add player" adds in place and stays open for the
 * next one. The picker's "Whole roster" is everyone, concert or not.
 *
 * One row of controls (#personnel-view): the concert, a search, and View,
 * Export and More. What is shown is ticked in View and said above the players;
 * the tools are in More; a problem is always on the page itself.
 *
 * Who is on a concert is the contracts that call them (`calledIds`, the
 * service roll's answer). What a contract cannot hold, the chairs each
 * section needs and who said yes, is the concert's `concertPersonnel` doc.
 * A parallel screen to the student roster on purpose, never a flag on it.
 */

const ROSTER = 'roster';

/** A Firestore patch: a field set to undefined is DELETED, not skipped
 *  (ignoreUndefinedProperties would drop it and the old value would stay). */
function withDeletes<T extends object>(patch: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) out[k] = v === undefined ? deleteField() : v;
  return out as T;
}

/** One person however the name is stored: "Ochoa Rojas, Ana" and "Ana Ochoa Rojas" are the same. */
const nameKey = (n: string) => displayName(n).toLowerCase();

export default function PersonnelManager({ initialPersonId, initialEventId }: {
  /** Open this person's card on arrival — a name picked in the staff search. */
  initialPersonId?: string;
  /** Open the roll on this service on arrival ("Take Roll" on a Today card). */
  initialEventId?: string;
}) {
  const { ensembles } = useEnsembles();
  const { events, loading: eventsLoading } = useEvents();
  const { pieces } = useRepertoire();
  const rosterRead = usePersonnel(), contractsRead = useContracts(), paymentsRead = usePayments();
  const live = { ...rosterRead, ...usePersonnelContacts(), ...contractsRead, ...paymentsRead };
  const loading = rosterRead.loading || contractsRead.loading || paymentsRead.loading;
  const { deletePersonnel, setContractNotes } = live;
  const {
    personnel, addPersonnel, updatePersonnel, contacts, savePersonnelContact: saveRaw,
    contracts, addContract, updateContract, signContract, countersignContract, voidContract, deleteContract,
    payments, addPayment, deletePayment,
  } = useFixtureWrites(live);
  /** Every contact write here: typing an email settles one the sheet has waiting (#sheet-email).
   *  The roster row is stamped too, so the sheet sync reads this as the Hub's newer edit. */
  const savePersonnelContact = async (id: string, patch: Omit<PersonnelContact, 'id'>) => {
    await saveRaw(id, staffContactPatch(contacts[id], patch, deleteField()));
    await updatePersonnel(id, {});
  };
  const { templates, addTemplate, updateTemplate, deleteTemplate } = useContractTemplates();
  const { members, invite, remove: removeSignIn } = useMemberEntries();
  const { directors: staffList } = useDirectors();
  const { concertDocs, loading: setupLoading, sheetLinks, saveSections, setSaidYes, saveDoubles, savePartHolder, setPrincipal, setConcertChair, copySetup, linkSheet } = useConcertPersonnel();
  /** Owner or Admin. The Personnel role may not invite, see sign-ins or link
   *  the sheet (firestore.rules), so none of that is offered to it. */
  const me = useCurrentDirector();
  const office = runsTheOffice(me);
  /** False for the Executive Director (#executive-view): the same screen with nothing on it that writes. */
  const edits = editsPayroll(me);
  // Sections with an add still saving: a second add there would read the
  // same free chair, so it waits for the first (addPlayer, addToConcert).
  const adding = useRef(new Set<string>());

  // ── Which concert ──
  const concerts = useMemo(() => events
    .filter(e => e.type === 'Concert' && e.status !== 'Cancelled')
    .sort((a, b) => a.date.localeCompare(b.date)), [events]);
  const defaultConcertId = (concerts.find(c => c.date >= todayStr()) ?? concerts[concerts.length - 1])?.id ?? ROSTER;
  // A part request in Requests arrives as ?event=<concert>&parts=1: that concert, on Parts.
  const [params] = useSearchParams();
  const partsAsked = Boolean(initialEventId) && params.get('parts') === '1';
  const [picked, setPicked] = useState<string | null>(partsAsked ? initialEventId ?? null : null);
  const concertId = picked ?? defaultConcertId;
  const concert: CalendarEvent | null = concerts.find(c => c.id === concertId) ?? null;
  const cdoc = concert ? concertDocs.find(d => d.id === concert.id) : undefined;
  const saidYes = useMemo(() => new Set(cdoc?.saidYes ?? []), [cdoc]);
  /** Extra seats on this concert (#doubling): Missy on Piccolo also on Flute. */
  const doubles = useMemo(() => cdoc?.doubles ?? [], [cdoc]);
  /** A concert with no setup yet can start from the last one's (#copy-concert). */
  const copyFrom = useMemo(() => (concert && !hasSetup(cdoc) ? lastSetup(concertDocs, concerts, concert) : undefined), [concert, cdoc, concertDocs, concerts]);

  /** What the View menu has ticked (#personnel-view). */
  const [view, setView] = useState<PersonnelView>(SHOW_EVERYONE);
  /** How the cards are arranged (#select-all). It outlives the concert; the whole roster has no contract or pay cards. */
  const [arrange, setArrange] = useState<Arrange>('section');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Another concert, or the one on screen going away: its ticks do not carry over, in View or on the players.
  const viewKey = concert?.id ?? ROSTER;
  const [viewOf, setViewOf] = useState(viewKey);
  if (viewOf !== viewKey) { setViewOf(viewKey); setView(SHOW_EVERYONE); setSelected(new Set()); }
  /** "Players | Parts" on a concert (#part-assignment). */
  const [partsOn, setPartsOn] = useState(partsAsked);
  // The Parts view's "has it" (#reader-fetch-table): the Owner's alone, read only while that view is open.
  const seesFetches = readsPartFetches(me);
  const [fetches, setFetches] = useState<Map<string, unknown>>();
  useEffect(() => (seesFetches && partsOn ? watchFetches(setFetches) : undefined), [seesFetches, partsOn]);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  /** The card's tab a row's status opened it on (#row-status). */
  const [openTab, setOpenTab] = useState<CardTab>('info');
  const [consumedPersonId, setConsumedPersonId] = useState<string | null>(null);
  if (initialPersonId && consumedPersonId !== initialPersonId && personnel.length > 0) {
    setConsumedPersonId(initialPersonId);
    if (personnel.some(p => p.id === initialPersonId)) setOpenId(initialPersonId);
  }
  const [editing, setEditing] = useState<Personnel | null | 'new'>(null);
  const [openContractId, setOpenContractId] = useState<string | null>(null);
  const [contractEdit, setContractEdit] = useState<{ person: Personnel; contract: Contract | null } | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [reportsOpen, setReportsOpen] = useDissolvedState(false);
  /** The bar's typed subject. It goes with the ticks. */
  const [message, setMessage] = useState('');
  /** The empty section just taken off a concert, for Put it back (#empty-section). */
  const [gone, setGone] = useState<{ concertId: string; name: string; at: number } | null>(null);
  const justOff = useRef(false); // "Put it back" takes the focus once, for the press that drew it, and not each time it is drawn again
  /** What More opened on the page itself: the Google Sheet's own box, or what the words mean. */
  const [box, setBox] = useState<'sheet' | 'words' | null>(null);
  const [attendanceOpen, setAttendanceOpen] = useState(edits && Boolean(initialEventId) && !partsAsked);
  /** What the bar's last action did, and an invitation run on its way: kept here, so they outlive the ticks. */
  const [note, setNote] = useState('');
  const [inviting, setInviting] = useState('');
  if (!selected.size && message) setMessage('');
  const openContract = openContractId != null ? contracts.find(c => c.id === openContractId) ?? null : null;

  const contractsByPerson = useMemo(() => {
    const m: Record<string, Contract[]> = {};
    for (const c of contracts) (m[c.personnelId] ??= []).push(c);
    return m;
  }, [contracts]);
  const paymentsByContract = useMemo(() => {
    const m: Record<string, Payment[]> = {};
    for (const p of payments) (m[p.contractId] ??= []).push(p);
    return m;
  }, [payments]);

  // ── Who is on the screen ──
  const called = useMemo(() => (concert ? calledIds(contracts, concert) : null), [concert, contracts]);
  const concertContract = (pid: string) => (concert ? contractFor(contractsByPerson[pid] ?? [], concert, pid) : undefined);
  // Roll marks at this concert's services (#aiso-roll): the services the
  // player's concert contract covers. Shown as a count; pay does not read it.
  const { records: rollMarks } = useServiceAttendance();
  const eventsById = useMemo(() => new Map(events.map(e => [e.id, e])), [events]);
  const rollTag = (pid: string): string | null => {
    const c = concertContract(pid);
    if (!c) return null;
    const n: Record<string, number> = {};
    for (const r of rollMarks) {
      const e = r.personnelId === pid && isRollMark(r.status) ? eventsById.get(r.eventId) : undefined;
      if (e && contractCovers(c, e, events)) n[r.status] = (n[r.status] ?? 0) + 1;
    }
    return ['Absent', 'Late', 'Excused'].filter(st => n[st]).map(st => `${n[st]} ${st.toLowerCase()}`).join('\u00a0· ') || null;
  };
  // Memoized so the Parts view, which works out every piece from these, does not redo it on each render.
  const pool = useMemo(() => personnel.filter(p => called ? called.has(p.id) : view.list === 'archived' ? p.status === 'Inactive' : p.status !== 'Inactive'), [personnel, called, view.list]);
  const rosterSections = personnel.filter(p => p.status !== 'Inactive').map(p => p.section ?? '');
  // A chair for this concert only (#concert-chair), then this concert's principals
  // take chair 1 (#section-principal): the seats every concert view shows. The
  // roster itself (`pool`, `personnel`) is never moved.
  const led = useMemo(() => (concert ? withPrincipals(withConcertChairs(pool, cdoc?.chairs), doubles, cdoc?.principals) : { people: pool, doubles }), [concert, pool, cdoc, doubles]);
  const programPieces = useMemo(() => (concert ? concertPieces(pieces, concert) : []), [pieces, concert]);
  const partHolders = useMemo(() => cdoc?.partHolders ?? [], [cdoc]);
  // A player who doubles has a row in each section; the people count stays `pool`.
  const cards = sectionCards(concert ? seatRows(led.people, led.doubles) : pool, concert ? cdoc?.sections : undefined, concert ? rosterSections : []);
  const sectionNames = cards.map(c => c.name).filter(Boolean);

  const q = normalizeText(search.trim());
  /** Search matches accents and all: "Dvorak" finds "Dvořák". */
  const nameMatches = (p: Personnel) => nameFound(p, q);
  const has = (p: Pick<Personnel, 'id'>, f: ShowOnly) => {
    const c = concert ? concertContract(p.id) : undefined;
    return playerIs(f, { contract: c, payments: c ? paymentsByContract[c.id] ?? [] : [], saidYes: saidYes.has(p.id), contact: contacts[p.id], signIns: members.filter(m => m.personnelId === p.id) });
  };
  /** The menu's counts: they ignore the search box and what is ticked. Open chairs counts sections. */
  const count = (f: ShowOnly) => {
    if (f !== 'open') return pool.filter(p => has(p, f)).length;
    const n = cards.filter(isOpen).length;
    return `${n} ${n === 1 ? 'section' : 'sections'}`;
  };
  const allRows = cards.flatMap(c => c.people);
  const inPart = (id: string) => countPeople(allRows.filter(p => orchestraPart(p) === id));
  const set = viewCount(view);
  const shownCards = shownSections(cards, view, has, q ? nameMatches : undefined);
  const shownLine = viewLine(view, countPeople(shownCards.flatMap(x => x.rows)), view.list === 'archived' ? personnel.length : pool.length, search.trim());
  /** Who is on the screen, once each: what "Select all" ticks. */
  const shownIds = [...new Set(shownCards.flatMap(x => x.rows.map(r => r.id)))];
  const narrowed = Boolean(set || q);
  const statusFor = (id: string) => { const c = concertContract(id); return rowStatus(c, c ? paymentsByContract[c.id] ?? [] : [], saidYes.has(id)); };
  const how = concert || !ARRANGE.find(a => a.id === arrange)?.on ? arrange : 'section';
  const groups = arranged(how, shownCards, cards, statusFor);
  /** A section just taken off (#empty-section): its line stands where its card stood, so nothing on the page moves. */
  const offLine = gone && gone.concertId === concert?.id && !sectionNames.includes(gone.name) && (
    <p key="off" className="pm-notice"><span role="status">{gone.name} is off this concert.</span> <button onClick={putSectionBack}
      ref={b => { if (b && justOff.current) { justOff.current = false; b.focus({ preventScroll: true }); } }}>Put it back</button></p>
  );
  const offAt = gone ? groups.findIndex(g => cards.indexOf(g.card) >= gone.at) : -1;
  const tick = (ids: string[], on: boolean) => setSelected(s => withTicks(s, ids, on));
  /** The ticked people, once each and A to Z, so the names a question gives can be checked. One deleted since is nobody. */
  const chosen = personnel.filter(p => selected.has(p.id)).sort((a, b) => byLastName(a.name, b.name));
  /** The controls' buttons take the focus when what was pressed goes away: View is the first, and More, or the one button that stands in its place, the last. */
  const tools = useRef<HTMLDivElement>(null);
  const focusOn = (menu: 'View' | 'More') => [...(tools.current?.querySelectorAll<HTMLElement>('.dir-tool-btn') ?? [])].at(menu === 'View' ? 0 : -1)?.focus({ preventScroll: true });
  const showEveryone = () => { setView(SHOW_EVERYONE); setSearch(''); focusOn('View'); };
  const shutBox = () => { setBox(null); focusOn('More'); };
  /** Tick or untick one thing in a group of the View menu. */
  const flip = <T,>(all: T[], x: T) => (all.includes(x) ? all.filter(y => y !== x) : [...all, x]);
  /** A concert search that finds nobody on the concert: who on the roster it does find. */
  const rosterMatches = concert && q && !shownCards.length ? personnel.filter(p => !called?.has(p.id) && nameMatches(p)).slice(0, 8) : [];

  // ── Writes ──
  function concertContractData(person: Pick<Personnel, 'name' | 'section' | 'seat'>, personnelId: string, cents: number) {
    return {
      personnelId, personnelName: person.name, category: 'chair' as const, position: 'Section',
      ...(person.section ? { section: person.section } : {}), ...(person.seat != null ? { seat: person.seat } : {}),
      ensembleIds: concert!.ensembleIds, eventIds: [concert!.id], startDate: concert!.date, endDate: concert!.date,
      baseRateCents: cents, baseRateBasis: 'flat' as const, status: 'Draft' as const,
    };
  }

  const stillAdding = (section: string) => `Still adding the last player to ${section}. Try again in a moment.`;
  /** No contract without the chair it needs (setConcertChair said no). */
  const chairNotConfirmed = (name: string) => `No contract drafted for ${displayName(name)}: the Hub did not confirm their chair. Try again.`;

  /** Add-in-place. A name already on the roster exactly once is that person. */
  async function addPlayer(card: SectionCard, rawName: string, email: string, cents: number | null): Promise<string> {
    if (adding.current.has(card.name)) return stillAdding(card.name);
    adding.current.add(card.name);
    try { return await addPlayerNow(card, rawName, email, cents); } finally { adding.current.delete(card.name); }
  }
  async function addPlayerNow(card: SectionCard, rawName: string, email: string, cents: number | null): Promise<string> {
    const name = toLastFirst(rawName);
    const same = personnel.filter(p => nameKey(p.name) === nameKey(name));
    // A roster player added to their own section keeps their chair while it is free (joinSeat).
    const seat = seatIn(card.name, card.people, same.length === 1 && same[0].section === card.name ? same[0].seat : undefined);
    let id = same.length === 1 ? same[0].id : undefined;
    if (id && called?.has(id)) return `${displayName(same[0].name)} is already on this concert. To put them in ${card.name} too, open their card and use “Also plays in”.`;
    if (id) {
      const p = same[0];
      // On a concert they sit here for this concert only (#concert-chair): their
      // usual section and chair stay as they are. On the whole roster, it is a move.
      if (!concert) await updatePersonnel(id, withDeletes({ section: card.name, seat, ...(p.status === 'Inactive' ? { status: 'SubList' as const } : {}) }));
      else {
        if (p.status === 'Inactive') await updatePersonnel(id, { status: 'SubList' });
        if ((p.section !== card.name || p.seat !== seat) && !(await setConcertChair(concert.id, id, { section: card.name, seat }))) return chairNotConfirmed(p.name);
      }
      if (email && !contacts[id]?.email) await savePersonnelContact(id, { email });
    } else {
      // Their usual seat is one no roster player in the section holds; on a
      // concert they take `seat` for it, a chair for that concert only when the two differ.
      const usual = concert ? rosterSeat(sectionRoster(card.name), seat) : seat;
      id = await addPersonnel({ name, status: 'Contracted', section: card.name, ...(usual != null ? { seat: usual } : {}), ensembleIds: concert?.ensembleIds ?? [] });
      if (!id) return 'Not saved. Check the connection and try again.';
      if (email) await savePersonnelContact(id, { email });
      if (concert && usual !== seat && !(await setConcertChair(concert.id, id, { section: card.name, seat }))) return chairNotConfirmed(name);
    }
    if (concert && cents != null) await addContract(concertContractData({ name, section: card.name, seat }, id, cents));
    return same.length === 1
      ? `${displayName(same[0].name)} was on the roster, and is now in ${card.name}${concert && same[0].section !== card.name ? ' for this concert. Their usual chair stays as it is' : ''}.`
      : '';
  }

  /** The section's active roster, on this concert or not. */
  const sectionRoster = (section: string) => personnel.filter(p => p.section === section && p.status !== 'Inactive');
  /** The chair a newcomer to this section takes on this screen: the lowest
   *  empty chair this concert needs, else past every seat in it. On a concert
   *  only its own seats count: a regular who is off it holds no chair there. */
  function seatIn(section: string, people: Pick<Personnel, 'seat'>[], usual?: number) {
    const card = cards.find(c => c.name === section);
    return joinSeat(usual, people, card?.needed, sectionRoster(section));
  }
  /** A section's rows on this concert. */
  const seatedIn = (section: string) => cards.find(c => c.name === section)?.people ?? [];

  /** A roster player joins this concert in their own chair unless someone on
   *  it already sits there (a sub): then the section's next free chair, for
   *  this concert only, so two players never share a chair. */
  async function addToConcert(p: Personnel, cents: number) {
    const section = p.section;
    if (!concert) return;
    if (section && adding.current.has(section)) { noteQueued(stillAdding(section)); return; }
    if (section) adding.current.add(section);
    try {
      const seat = section ? seatIn(section, seatedIn(section).filter(x => x.id !== p.id), p.seat) : p.seat;
      const moved = !!section && seat !== p.seat;
      // The chair first, and the contract only once it is saved: no half-done add.
      if (moved && !(await setConcertChair(concert.id, p.id, { section, ...(seat != null ? { seat } : {}) }))) return;
      const id = await addContract(concertContractData({ ...p, seat }, p.id, cents));
      // No contract after all: take the chair back, so it cannot seat them on a later add.
      if (!id && moved) await setConcertChair(concert.id, p.id, null);
    } finally {
      if (section) adding.current.delete(section);
    }
  }

  /** Names the add row suggests: this section's sub list first, then the rest of the roster not on this concert. */
  function addNames(section: string) {
    const off = personnel.filter(p => p.status !== 'Inactive' && !called?.has(p.id));
    const subs = off.filter(p => p.section === section && p.status === 'SubList');
    return [...subs, ...off.filter(p => !subs.includes(p))].map(p => lastFirst(p.name));
  }

  // ── Extra seats and their pay (#doubling) ──
  function addSeat(pid: string, section: string) {
    if (!concert) return;
    const seat = seatIn(section, cards.find(c => c.name === section)?.people ?? []);
    void saveDoubles(concert.id, [...doubles, { personnelId: pid, n: nextDoubleN(doubles, pid), section, ...(seat != null ? { seat } : {}) }]);
  }
  function changeSeat(d: DoubleSeat, patch: { section?: string; seat?: number }) {
    if (!concert) return;
    const section = patch.section ?? d.section;
    const seat = patch.section ? seatIn(section, cards.find(c => c.name === section)?.people ?? []) : 'seat' in patch ? patch.seat : d.seat;
    void saveDoubles(concert.id, doubles.map(x => (x === d ? { personnelId: d.personnelId, n: d.n, section, ...(seat != null ? { seat } : {}) } : x)));
  }
  function removeSeat(d: DoubleSeat, k?: Contract) {
    if (!concert) return;
    void saveDoubles(concert.id, doubles.filter(x => x !== d));
    // The Hub's own follow-on write, not a person's edit: quiet, so it emails the player nothing.
    if (k && (k.status === 'Draft' || k.status === 'Sent') && doublingCents(k.lineItems, d.n) != null) void updateContract(k.id, { lineItems: withDoubling(k.lineItems, d.n, '', 0) }, { quiet: true });
  }

  async function saveNeeded(card: SectionCard, needed: number | undefined) {
    if (!concert) return;
    await saveSections(concert.id, cards.filter(c => c.name).map(c => ({ name: c.name, needed: c.name === card.name ? needed : c.needed })));
  }

  /** An empty section off this concert, and back (#empty-section). Only the section list is written: never a chair, a principal or a part.
   *  ponytail: the list is written whole, as the chairs needed are; two people editing it in the same second can still lose one edit. */
  function takeSectionOff(card: SectionCard) {
    if (!concert) return;
    setGone({ concertId: concert.id, name: card.name, at: cards.indexOf(card) });
    justOff.current = true;
    void saveSections(concert.id, cards.filter(c => c.name && c !== card));
  }
  function putSectionBack() {
    if (!concert || !gone) return;
    const now = cdoc?.sections ?? [];
    setGone(null);
    focusOn('View');
    void saveSections(concert.id, [...now.slice(0, gone.at), { name: gone.name }, ...now.slice(gone.at)]);
  }

  async function saveContract(data: ContractDraftData) {
    if (!contractEdit) return;
    const prior = contractEdit.contract;
    if (prior) {
      const patch: Record<string, unknown> = { ...data };
      if (data.seat == null && prior.seat != null) patch.seat = deleteField();
      if (data.baseRateQuantity == null && prior.baseRateQuantity != null) patch.baseRateQuantity = deleteField();
      await updateContract(prior.id, patch as Partial<Contract>);
    } else {
      const id = await addContract({ ...data, status: 'Draft' });
      if (id) setOpenContractId(id);
    }
  }

  /** The concertmaster (#concertmaster): at most one on the roster. Clearing
   *  anyone else marked and marking this player are ONE batch, so a refused
   *  write leaves the roster as it was, never with two.
   *  ponytail: two office staff ticking different players at the same moment
   *  can still leave two; a transaction over the roster if that ever happens. */
  async function setConcertmaster(id: string, on: boolean) {
    const others = personnel.filter(p => p.concertmaster && p.id !== id);
    if (!db) { // the fixture build's in-memory writes
      for (const p of others) await updatePersonnel(p.id, withDeletes({ concertmaster: undefined }));
      await updatePersonnel(id, withDeletes({ concertmaster: on ? true : undefined }));
      return;
    }
    await concertmasterBatch(others.map(p => p.id), id, on);
  }

  /** Invite, unless a first invitation would open an empty Hub: they see no Draft. */
  function inviteOne(p: Personnel): Promise<string> {
    const hasSignIn = members.some(m => m.personnelId === p.id);
    if (draftBlocksInvite(contractsByPerson[p.id] ?? [], hasSignIn, todayStr())) return Promise.resolve('Mark the contract Sent first, so they can see their calls.');
    if (emailToConfirm(contacts[p.id])) return Promise.resolve('The sheet sent a new email for them. Use it or keep the old one first (above).');
    return invite(p.id, p.preferredName || p.name, contacts[p.id]?.email ?? '');
  }

  // ── Numbers at the top ──
  // Still to pay counts agreed contracts only (takesPayment); a Draft or Sent
  // fee is shown apart as unsigned, and a contract with no total is counted, never read as $0.
  const money = { toPay: 0, unsigned: 0, unknown: 0 };
  for (const p of concert ? pool : []) {
    const c = concertContract(p.id);
    const total = c ? contractTotalCents(c) : null;
    if (!c) continue;
    if (total == null) money.unknown++;
    else if (takesPayment(c)) money.toPay += Math.max(0, total - paidCents(paymentsByContract[c.id] ?? []));
    else money.unsigned += total;
  }
  const canInvite = pool.filter(p => has(p, 'notinvited') && invitable(contacts[p.id])).length;
  // Everyone here with an address waiting, whatever View has ticked. The notice goes only once all of them are what is shown.
  const waiting = (concert ? pool : personnel.filter(p => p.status !== 'Inactive')).filter(p => has(p, 'confirm'));
  const emailsToConfirm = waiting.length;
  const waitingShown = view.show.includes('confirm') && waiting.every(p => shownCards.some(x => x.rows.some(r => r.id === p.id)));
  const link = concert ? sheetLinks.find(l => l.id === `concertRoster__${concert.id}`) : undefined;
  const onParts = Boolean(concert) && partsOn;
  const usualFee = useMemo(() => usualFeeCents(contracts.filter(c => c.status !== 'Void' && concert && c.eventIds?.includes(concert.id))), [contracts, concert]);

  const open = openId ? personnel.find(p => p.id === openId) ?? null : null;
  const openCC = open ? concertContract(open.id) : undefined;
  /** Their chair on this concert only (#concert-chair), if staff gave one. */
  const concertChair = open && concert ? cdoc?.chairs?.find(c => c.personnelId === open.id) : undefined;
  // With a concert picked, Mark as sent means that concert's contracts, never a later concert's draft.
  const selectedDrafts = chosen.map(({ id }) => (concert ? concertContract(id) : [...(contractsByPerson[id] ?? [])].filter(c => c.status !== 'Void').sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0]))
    .filter((c): c is Contract => c?.status === 'Draft');
  // Named with the call it is for: on the whole roster these can be for different concerts.
  const draftWords = (c: Contract) => (concert ? displayName(c.personnelName) : `${displayName(c.personnelName)} (${contractLabel(c as unknown as Record<string, unknown>, events)})`);
  const readyDrafts = selectedDrafts.filter(c => c.termsText?.trim()), bareDrafts = selectedDrafts.filter(c => !c.termsText?.trim());
  // What inviteOne and invite() would refuse is left out before counting, and named.
  // Staff addresses are known to the Owner only (listing `directors` is theirs);
  // for an Admin the server's own check still refuses one, named in the tally.
  const staffAt = new Set(staffList.map(d => d.email.trim().toLowerCase()));
  const draftWaits = (p: Personnel) => draftBlocksInvite(contractsByPerson[p.id] ?? [], members.some(m => m.personnelId === p.id), todayStr());
  const staffAddress = (p: Personnel) => staffAt.has((contacts[p.id]?.email ?? '').trim().toLowerCase());
  // One who waits on a Draft is set apart first, so they do not hold a shared address the other could be invited at.
  const invitees = chosen.filter(p => p.status !== 'Inactive');
  const inv = inviteList(invitees.filter(p => !draftWaits(p)), contacts, members);
  const toInvite = inv.invite.filter(p => !staffAddress(p));
  const who = (p: Personnel) => displayName(p.name);
  const notInvited = [
    ...inv.signedIn.map(x => `${who(x.person)} already signs in as ${x.email}`),
    ...invitees.filter(draftWaits).map(p => `${who(p)}'s contract is still a Draft (mark it as sent first)`),
    ...inv.invite.filter(staffAddress).map(p => `${who(p)}'s address signs in as staff`),
    ...inv.shared.map(p => `${who(p)} shares an address that is already another player's sign-in`),
    ...inv.sameAddress.map(p => `${who(p)} shares an address with another player selected here`),
    ...inv.toConfirm.map(p => `${who(p)} has a new email from the sheet to confirm (open their card to use it or keep the old one)`),
    ...inv.noEmail.map(p => `${who(p)} has no email we can use`),
    ...chosen.filter(p => p.status === 'Inactive').map(p => `${who(p)} is archived`),
  ];
  const invitedBefore = (p: Personnel) => members.some(m => m.personnelId === p.id);
  // Twenty-seven invitations take a while: each is judged on what is known when its turn comes, not when Send was pressed.
  const latest = useRef({ inviteOne, personnel });
  useEffect(() => { latest.current = { inviteOne, personnel }; });
  async function inviteTicked() {
    if (inviting) return;
    if (inviteRunning) { setNote('The last invitations are still going out. Try again in a minute.'); return; }
    inviteRunning = true;
    let sent = 0; const failed: string[] = [];
    // One at a time: the server's mailbox cap is per hour, and a tally beats 80 parallel calls.
    try {
      for (const [i, p] of toInvite.entries()) {
        setInviting(`Inviting ${i + 1} of ${toInvite.length}. Keep this page open.`);
        const now = latest.current.personnel.find(x => x.id === p.id);
        const said = !now ? 'no longer on the roster' : now.status === 'Inactive' ? 'archived' : await latest.current.inviteOne(now).catch(() => 'failed');
        if (said === CONFIRM_FIRST && !sent && !failed.length) { setNote(`Nobody was invited. ${CONFIRM_FIRST}`); return; }
        if (said.startsWith('Invitation sent')) sent++; else failed.push(`${who(p)}: ${said.replace(/\.$/, '')}`);
      }
      const tally = `${sent} ${sent === 1 ? 'invitation' : 'invitations'} sent.${sent ? ' Each link works for 14 days.' : ''}`;
      setNote(`${tally}${failed.length ? ` Not sent: ${failed.join('; ')}.` : ''}${notInvited.length ? ` Not invited: ${notInvited.join('; ')}.` : ''}`);
    } finally { inviteRunning = false; setInviting(''); }
  }
  /** Clear goes away with the bar, so the focus goes to Select all, or to View when nobody is on the screen. */
  const clearTicks = () => { setSelected(new Set()); setNote(''); const all = document.getElementById('pm-all'); if (all) all.focus({ preventScroll: true }); else focusOn('View'); };
  const isEmpty = !loading && personnel.length === 0;
  const today = todayStr();

  // Lists and export takes the place of the cards (#personnel-lists).
  if (reportsOpen) return (
    <div className="pm">
      <Suspense fallback={<p className="dir-loading">Loading…</p>}>
        <PersonnelReports
          people={led.people} doubles={led.doubles} cards={cards} chosen={new Set(chosen.map(p => p.id))} shown={new Set(shownIds)}
          allPeople={personnel} contacts={contacts} contracts={contracts} payments={payments} events={events} concert={concert}
          saidYes={saidYes} rollMarks={rollMarks} office={office} onClose={() => setReportsOpen(false)}
        />
      </Suspense>
    </div>
  );

  return (
    <div className="pm">
      <div className="pm-top">
        <Pick className="dir-select pm-concert" aria-label="Concert" value={concertId} onChange={e => { setPicked(e.target.value); setBox(null); }}>
          {concerts.map(c => (
            <option key={c.id} value={c.id}>{c.title || 'Concert'} · {formatDate(c.date, { weekday: 'short', month: 'short', day: 'numeric', ...(pickerYear(c.date, today) ? { year: 'numeric' as const } : {}) })}</option>
          ))}
          <option value={ROSTER}>Whole roster</option>
        </Pick>
        {!onParts && personnel.length > 0 && (
          <input className="dir-input pm-search" type="search" placeholder="Search players" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search players" />
        )}
        <div className="pm-tools" ref={tools}>
          <PersonnelMenu icon={<ListFilter size={17} />} label={set && !onParts ? `View (${set})` : 'View'}>
            {!onParts && (
              <MenuGroup title="Arrange">
                {ARRANGE.filter(a => concert || !a.on).map(a => <MenuRound key={a.id} label={a.label} on={how === a.id} onPick={() => setArrange(a.id)} />)}
              </MenuGroup>
            )}
            {!onParts && (
              <MenuGroup title="Show only">
                {showChoices(Boolean(concert), office).map(f => (
                  <MenuTick key={f.id} label={f.label} n={count(f.id)} on={view.show.includes(f.id)} onChange={() => setView(v => ({ ...v, show: flip(v.show, f.id) }))}
                    small={f.id === 'notinvited' ? `${canInvite} with an email we can invite` : undefined} />
                ))}
              </MenuGroup>
            )}
            {!concert && (
              <MenuGroup title="Which list">
                <MenuRound label="Everyone" on={view.list === 'all'} onPick={() => setView(v => ({ ...v, list: 'all' }))} />
                <MenuRound label="Sub list" n={personnel.filter(p => p.status === 'SubList').length} on={view.list === 'subs'} onPick={() => setView(v => ({ ...v, list: 'subs' }))} />
                <MenuRound label="Archived" n={personnel.filter(p => p.status === 'Inactive').length} on={view.list === 'archived'} onPick={() => setView(v => ({ ...v, list: 'archived' }))} />
              </MenuGroup>
            )}
            {!onParts && (
              <MenuGroup title="Part of the orchestra">
                {ORCHESTRA_PARTS.filter(x => x.id !== 'other' || inPart('other') > 0 || view.parts.includes('other')).map(x => (
                  <MenuTick key={x.id} label={x.label} n={inPart(x.id)} on={view.parts.includes(x.id)} onChange={() => setView(v => ({ ...v, parts: flip(v.parts, x.id) }))} />
                ))}
              </MenuGroup>
            )}
            {concert && (
              <MenuGroup title="Look at">
                <MenuRound label="Players" on={!partsOn} onPick={() => setPartsOn(false)} />
                <MenuRound label="Parts" on={partsOn} onPick={() => setPartsOn(true)} />
              </MenuGroup>
            )}
          </PersonnelMenu>
          {personnel.length > 0 && <button className="dir-tool-btn" data-opens="lists" onClick={() => setReportsOpen(true)}><Share size={17} /> Export</button>}
          {edits ? (
            <PersonnelMenu icon={<Ellipsis size={17} />} label="More">
              <MenuAction icon={<ClipboardList size={17} />} label="Take Roll" onPick={() => setAttendanceOpen(true)} />
              <MenuAction icon={<UserPlus size={17} />} label="Add a person" small="Conductor, staff, or a player with full details" onPick={() => setEditing('new')} />
              <MenuAction icon={<FileText size={17} />} label="Contract templates" onPick={() => setTemplatesOpen(true)} />
              {concert && office && <MenuAction icon={<Sheet size={17} />} label="Google Sheet" small={sheetWords(link)} onPick={() => setBox('sheet')} />}
              <MenuAction icon={<Upload size={17} />} label="Import a spreadsheet" onPick={() => setImportOpen(true)} />
              <MenuAction icon={<CircleHelp size={17} />} label="What the words mean" onPick={() => setBox('words')} />
            </PersonnelMenu>
          ) : (
            // For someone who only looks this is all More would hold, so it is the button itself.
            <button className="dir-tool-btn" aria-expanded={box === 'words'} onClick={() => setBox(box ? null : 'words')}><CircleHelp size={17} /> What the words mean</button>
          )}
        </div>
      </div>

      {box === 'words' && <WordsBox edits={edits} onClose={shutBox} />}

      {concert && office && (
        <SheetLink
          key={concert.id}
          shown={box === 'sheet'} onShow={() => setBox('sheet')} onClose={shutBox}
          link={link}
          onLink={tab => linkSheet(concert.id, tab)}
        />
      )}

      <div className="pm-lines">
      {onParts ? (
        <p className="pm-notice">This is who plays each part. <button onClick={() => { setPartsOn(false); focusOn('View'); }}>Back to the players</button></p>
      ) : loading ? (
        <p className="pm-sum" role="status">Loading the players…</p>
      ) : personnel.length > 0 && (
        <p className="pm-sum">
          <span><b>{pool.length}</b> {view.list === 'archived' && !concert ? 'archived' : pool.length === 1 ? 'player' : 'players'}</span>
          {concert && <span><b>{pool.filter(p => saidYes.has(p.id)).length}</b> said yes</span>}
          {concert && <span><b>{formatCents(money.toPay)}</b> still to pay</span>}
          {money.unsigned > 0 && <span><b>{formatCents(money.unsigned)}</b> not signed yet</span>}
          {money.unknown > 0 && <span><b>{money.unknown}</b> with no total</span>}
        </p>
      )}
      {!onParts && emailsToConfirm > 0 && !waitingShown && (
        <p className="pm-notice">
          {emailsToConfirm} {emailsToConfirm === 1 ? 'email' : 'emails'} to confirm. <button onClick={() => { setView({ ...SHOW_EVERYONE, show: ['confirm'] }); setSearch(''); focusOn('View'); }}>Show {emailsToConfirm === 1 ? 'the player' : 'the players'}</button>
        </p>
      )}
      </div>

      {!onParts && edits && concert && copyFrom && (
        <div className="pm-sheet">
          <span>
            Nothing set up for this concert yet. Copy the sections, chairs needed, principals, chairs for that concert only and part assignments from <b>{copyFrom.concert.title || 'Concert'}, {formatDate(copyFrom.concert.date, { month: 'short', day: 'numeric', year: 'numeric' })}</b>? Contracts, who said yes and payments are not copied.
          </span>
          <button className="dir-tool-btn" onClick={() => void copySetup(concert.id, copiedSetup(copyFrom.doc, concertPieces(pieces, concert).map(p => p.id)))}>Copy from last concert</button>
        </div>
      )}

      {!onParts && shownLine && (
        <p className="pm-notice pm-says"><span role="status">{shownLine}</span> <button onClick={showEveryone}>Show everyone</button></p>
      )}

      {concert && partsOn && (
        <PartsView
          key={concert.id}
          pieces={programPieces}
          people={led.people}
          doubles={led.doubles}
          holders={partHolders}
          draftIds={new Set(led.people.filter(p => concertContract(p.id)?.status === 'Draft').map(p => p.id))}
          nameOf={id => personnel.find(p => p.id === id)?.name ?? 'Someone no longer on the roster'}
          onSave={edits ? change => savePartHolder(concert.id, change) : undefined}
          fetches={seesFetches ? fetches : undefined}
        />
      )}

      {!onParts && shownIds.length > 0 && (
        <label className="pm-all"><TickAll id="pm-all" ids={shownIds} ticked={selected} onChange={on => tick(shownIds, on)} /> Select all {shownIds.length}{narrowed ? ' shown' : ''}</label>
      )}
      {!onParts && chosen.length > 0 && (
        <button className="pm-skip" onClick={() => document.getElementById('pers-bar')?.focus()}>Skip to what to do with the {chosen.length} selected</button>
      )}

      {!onParts && groups.length > 0 && (
        <div className="pm-grid">
          {groups.flatMap(({ title, card, rows }, i) => [i === offAt && offLine, (
            <SectionCardView
              key={`${how} ${title}`} title={title} how={how} card={card} rows={rows} concert={concert} narrowed={narrowed}
              contacts={contacts} rollTag={rollTag} selected={selected} openId={openId}
              usualFeeCents={usualFee}
              statusFor={statusFor}
              edits={edits}
              names={addNames(card.name)}
              onOpen={(id, tab = 'info') => { setOpenTab(tab); setOpenId(id); }}
              onTick={tick}
              onNeeded={n => saveNeeded(card, n)}
              onOff={edits && concert && !loading && !setupLoading && !copyFrom && comesOff(card, cards) ? () => takeSectionOff(card) : undefined}
              onAdd={(name, email, cents) => addPlayer(card, name, email, cents)}
            />
          )])}
          {offAt < 0 && offLine}
        </div>
      )}

      {!onParts && isEmpty && (
        <div className="dir-empty">
          <Users size={40} />
          <h3>No players yet</h3>
          {edits && <p>Use “+ Add player” under a section, Import a spreadsheet, or More, then Add a person, for a conductor or staff member.</p>}
        </div>
      )}
      {!onParts && !loading && shownCards.length > 0 && !groups.length && personnel.length > 0 && (
        <div className="dir-empty">
          <Users size={40} />
          <h3>Nobody here yet</h3>
          <p>To see the empty sections{edits ? ' and add players to them' : ''}, open View and choose By section.</p>
        </div>
      )}
      {!onParts && !loading && personnel.length > 0 && shownCards.length === 0 && (
        <div className="dir-empty">
          <Users size={40} />
          <h3>Nothing to show</h3>
          <p>{q && !set ? `No one${concert ? ' on this concert' : ''} matches “${search}”.` : view.show.join() === 'open' && !view.parts.length ? 'Every section with a chair count is full.' : 'Nobody in this view.'}</p>
          {rosterMatches.length > 0 && (
            <>
              <p>On the roster, not on this concert{edits ? '. Open their card, then Pay, to add them' : ''}:</p>
              <ul className="pm-matches">
                {rosterMatches.map(p => (
                  <li key={p.id}><button className="dir-tool-btn" onClick={() => setOpenId(p.id)}>Open {displayName(p.name)}{p.section ? ` (${p.section})` : ''}</button></li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {!onParts && (chosen.length > 0 || inviting || note) && (
        <PersonnelEmailBar
          message={message} setMessage={setMessage}
          people={chosen} onScreen={new Set(shownIds)}
          contacts={contacts}
          readyDrafts={edits ? readyDrafts.map(draftWords) : []}
          bareDrafts={edits ? bareDrafts.map(draftWords) : []}
          onConcert={Boolean(concert)}
          onMarkSent={() => {
            // A contract goes out with its terms: one with no agreement text stays a Draft.
            // The bar asks first, in the page.
            void markSent(readyDrafts, events, office, id => updateContract(id, { status: 'Sent' }));
          }}
          inviteNames={office ? toInvite.filter(p => !invitedBefore(p)).map(who) : []}
          againNames={office ? toInvite.filter(invitedBefore).map(who) : []}
          notInvited={office ? notInvited : []}
          onInvite={() => void inviteTicked()}
          inviting={inviting} note={note} setNote={setNote}
          onExport={() => setReportsOpen(true)}
          onClear={clearTicks}
        />
      )}

      {open && <RecordOpened action="player.open" doc={`personnel/${open.id}`} name={displayName(open.name)} />}
      {open && (
        <PlayerCard
          history={<RecordHistory player={open.id} />}
          key={`${open.id}#${openTab}`}
          initialTab={openTab}
          person={open}
          contact={contacts[open.id] ?? null}
          paperCalls={paperCalls(open.id, contracts, events, todayStr())}
          signIns={members.filter(m => m.personnelId === open.id)}
          office={office}
          edits={edits}
          owner={isHubOwner(me)}
          active={!openContract && contractEdit === null && editing === null}
          partChanges={concert ? partChangesFor(concertPieces(pieces, concert), led.people, led.doubles, cdoc?.partHolders, open.id) : 0}
          eventTitle={id => { const e = eventsById.get(id); return e ? e.title || e.date : undefined; }}
          concert={concert}
          contract={openCC}
          contracts={contractsByPerson[open.id] ?? []}
          reachNote={c => (eventsLoading ? null : contractReachNote(c, events))}
          payments={payments.filter(p => p.personnelId === open.id)}
          saidYes={saidYes.has(open.id)}
          sections={sectionNames}
          parts={concert ? (() => {
            const seats = playerSeats(led.people.find(p => p.id === open.id) ?? open, led.doubles.filter(d => d.personnelId === open.id));
            // The seats they lead: those in a section this concert names them principal of (#reader-layers).
            const sections = (cdoc?.principals ?? []).filter(x => x.personnelId === open.id).map(x => x.section);
            return partsFor(pieces, concert, seats, { holders: cdoc?.partHolders, personnelId: open.id, concertmaster: open.concertmaster === true, led: seats.filter(x => !!x.section && sections.includes(x.section)) });
          })() : []}
          program={concert ? concertPieces(pieces, concert).filter(p => !p.tacet) : []}
          concertSeat={(led.people.find(p => p.id === open.id) ?? open).seat}
          concertChair={concertChair}
          onUsualChair={() => { if (concert) void setConcertChair(concert.id, open.id, null); }}
          chairTaken={seat => (concertChair ? chairTakenLine(seatedIn(concertChair.section), open.id, concertChair.section, seat) : null)}
          onConcertChair={patch => {
            if (!concert || !concertChair) return;
            if (patch.section == null && chairTakenLine(seatedIn(concertChair.section), open.id, concertChair.section, patch.seat)) return;
            // A new section takes its next free chair on this concert, as on the roster.
            const section = patch.section ?? concertChair.section;
            const seat = patch.section != null
              ? seatIn(section, (cards.find(c => c.name === section)?.people ?? []).filter(p => p.id !== open.id || p.extraSeat != null))
              : patch.seat;
            void setConcertChair(concert.id, open.id, { section, ...(seat != null ? { seat } : {}) });
          }}
          principalOf={concert ? (cdoc?.principals ?? []).filter(x => x.personnelId === open.id).map(x => x.section) : []}
          onPrincipal={(section, on) => { if (concert) void setPrincipal(concert.id, section, on ? open.id : null); }}
          extraSeats={concert ? doubles.filter(d => d.personnelId === open.id) : []}
          movedSeats={led.doubles.filter(d => d.personnelId === open.id)}
          onAddSeat={section => addSeat(open.id, section)}
          onChangeSeat={changeSeat}
          onRemoveSeat={d => removeSeat(d, openCC)}
          onDoublingFee={(d, cents) => { if (openCC) void updateContract(openCC.id, { lineItems: withDoubling(openCC.lineItems, d.n, d.section, cents) }); }}
          onCartage={cents => { if (openCC) void updateContract(openCC.id, { lineItems: withCartage(openCC.lineItems, cents) }); }}
          usualFeeCents={usualFee}
          onPerson={patch => void updatePersonnel(open.id, withDeletes(patch))}
          onConcertmaster={on => void setConcertmaster(open.id, on)}
          onSection={section => {
            // The roster seat counts the whole active section, so the roster never holds two seat 2s.
            const others = personnel.filter(p => p.id !== open.id && p.section === section && p.status !== 'Inactive');
            void updatePersonnel(open.id, withDeletes({ section, seat: nextSeat(others) }));
          }}
          onContact={patch => void savePersonnelContact(open.id, patch as Omit<PersonnelContact, 'id'>)}
          onSaidYes={yes => { if (concert) void setSaidYes(concert.id, open.id, yes); }}
          onFee={cents => { if (openCC) void updateContract(openCC.id, { baseRateCents: cents }); }}
          onAddToConcert={cents => { void addToConcert(open, cents); }}
          onTakeOff={() => {
            if (!concert || !openCC) return;
            void (openCC.status === 'Draft' ? deleteContract(openCC.id) : voidContract(openCC.id));
            void setSaidYes(concert.id, open.id, false);
            if (doubles.some(d => d.personnelId === open.id)) void saveDoubles(concert.id, doubles.filter(d => d.personnelId !== open.id));
            if (concertChair) void setConcertChair(concert.id, open.id, null);
          }}
          onMarkPaid={() => {
            // Only an agreed contract takes a payment (takesPayment).
            if (!openCC || !takesPayment(openCC)) return;
            const total = contractTotalCents(openCC);
            const left = total == null ? 0 : total - paidCents(paymentsByContract[openCC.id] ?? []);
            if (left > 0) void addPayment({ contractId: openCC.id, personnelId: open.id, amountCents: left, paidOn: todayStr(), method: startingPayMethod(PAY_METHODS, ORG.payMethods, contacts[open.id]?.payMethod) });
          }}
          onDeletePayment={id => void deletePayment(id)}
          onOpenContract={c => setOpenContractId(c.id)}
          onNewContract={() => setContractEdit({ person: open, contract: null })}
          onMoreDetails={() => setEditing(open)}
          onInvite={() => inviteOne(open)}
          onRemoveSignIn={() => removeSignIn(open.id)}
          onClose={() => setOpenId(null)}
        />
      )}

      {/* Contract sheet — stacks over the player card; closing returns there. */}
      {openContract && contractEdit === null && <RecordOpened action="contract.open" doc={`contracts/${openContract.id}`} name={displayName(openContract.personnelName)} />}
      {openContract && contractEdit === null && (
        <ContractSheet
          history={<RecordHistory doc={`contracts/${openContract.id}`} />}
          contract={openContract}
          edits={edits}
          templates={templates}
          onEdit={() => {
            const p = personnel.find(pp => pp.id === openContract.personnelId);
            if (p) setContractEdit({ person: p, contract: openContract });
          }}
          onMarkSent={() => { if (openContract.termsText?.trim()) void markSent([openContract], events, office, id => updateContract(id, { status: 'Sent' })); }}
          onSign={sig => signContract(openContract.id, sig)}
          onCountersign={() => countersignContract(openContract.id)}
          onVoid={() => {
            // As Take off does: a voided contract for this concert is no longer a yes.
            if (concert && openContract.eventIds?.includes(concert.id)) void setSaidYes(concert.id, openContract.personnelId, false);
            return voidContract(openContract.id);
          }}
          onDeleteDraft={() => deleteContract(openContract.id)}
          onSaveNotes={n => setContractNotes(openContract.id, n)}
          payments={paymentsByContract[openContract.id] ?? []}
          defaultMethod={contacts[openContract.personnelId]?.payMethod}
          onMarkPaid={async p => { if (takesPayment(openContract)) await addPayment({ contractId: openContract.id, personnelId: openContract.personnelId, ...p }); }}
          onDeletePayment={deletePayment}
          events={eventsLoading ? undefined : events}
          onClose={() => setOpenContractId(null)}
        />
      )}

      {contractEdit !== null && (
        <ContractForm
          person={contractEdit.person}
          contract={contractEdit.contract}
          templates={templates}
          onSave={saveContract}
          onClose={() => setContractEdit(null)}
        />
      )}

      {attendanceOpen && (
        <ServiceAttendanceSheet personnel={personnel} contracts={contracts} ensembles={ensembles} rosterLoading={rosterRead.loading || contractsRead.loading} initialEventId={initialEventId} onClose={() => setAttendanceOpen(false)} />
      )}
      {importOpen && (
        <PersonnelImport ensembles={ensembles} concerts={concerts.filter(c => c.date >= todayStr())} existingNames={personnel.map(p => p.name)} held={personnel.map(p => ({ ...contacts[p.id], ...p }))} onClose={() => setImportOpen(false)} />
      )}
      {templatesOpen && (
        <ContractTemplatesView
          templates={templates}
          needing={contracts.filter(needsAgreement)}
          onAttach={t => contracts
            .filter(c => needsAgreement(c) && c.category === t.category)
            .forEach(c => void updateContract(c.id, { termsText: t.bodyText, templateId: t.id, templateVersion: t.version }))}
          onAdd={addTemplate} onUpdate={updateTemplate} onDelete={deleteTemplate} onClose={() => setTemplatesOpen(false)} />
      )}

      {editing !== null && (
        <PersonnelForm
          person={editing === 'new' ? null : editing}
          contact={editing !== 'new' ? contacts[editing.id] ?? null : null}
          ensembles={ensembles}
          hasContracts={editing !== 'new' && (contractsByPerson[editing.id] ?? []).length > 0}
          sections={[...new Set(rosterSections.filter(Boolean))].sort()}
          instruments={personnel.flatMap(p => [p.instrument ?? '', ...(p.doubles ?? [])])}
          hasSignIn={office && editing !== 'new' && members.some(m => m.personnelId === editing.id)}
          findSame={(n, e) => personnel.find(p => nameKey(p.name) === nameKey(n) || (!!e && (contacts[p.id]?.email ?? '').trim().toLowerCase() === e.toLowerCase()))}
          onOpenExisting={setOpenId}
          onSave={async (data, contact, { removeSignIn: dropSignIn }) => {
            if (editing === 'new') {
              const newId = await addPersonnel(data);
              if (newId) await savePersonnelContact(newId, contact);
              // Open the new card, so it is plain whether they are on this concert.
              if (newId) setOpenId(newId);
            } else {
              // updateDoc keeps keys the patch omits, so an emptied seat has
              // to be deleted explicitly — the one field the form clears by
              // omission rather than by writing ''.
              const patch: Partial<Omit<Personnel, 'id'>> = { ...data };
              if (data.seat == null && editing.seat != null) (patch as Record<string, unknown>).seat = deleteField();
              await updatePersonnel(editing.id, patch);
              await savePersonnelContact(editing.id, contact);
              if (dropSignIn) await removeSignIn(editing.id);
            }
          }}
          onDelete={
            // Archive-over-delete once contracts point at someone: the delete
            // option simply doesn't exist then.
            // Delete is the office's (Owner or Admin): only they can also
            // remove the sign-in behind the row.
            editing !== 'new' && office && (contractsByPerson[editing.id] ?? []).length === 0
              ? async () => {
                  // A deleted row leaves no way in behind it: the sign-in goes
                  // too, once the row is gone.
                  const signIn = members.some(m => m.personnelId === editing.id);
                  // The person and their private contact card go in one write
                  // (no orphaned payroll-adjacent card); Undo restores both.
                  await deletePersonnel(editing.id, contacts[editing.id],
                    signIn ? async () => /^(Sign-in removed|They have no sign-in)/.test(await removeSignIn(editing.id)) : undefined);
                  setOpenId(null);
                }
              : undefined
          }
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function SectionCardView({ title, how, narrowed, card, rows, concert, contacts, rollTag, selected, openId, usualFeeCents, statusFor, edits, names, onOpen, onTick, onNeeded, onOff, onAdd }: ArrangedCard & {
  how: Arrange;
  /** View or the search is hiding someone, so its heading's tick says "shown". */
  narrowed: boolean;
  concert: CalendarEvent | null;
  contacts: Record<string, PersonnelContact>; rollTag: (id: string) => string | null; selected: Set<string>; openId: string | null;
  usualFeeCents?: number;
  /** A player's Contract, Paid and Said yes on this concert (rowStatus, #row-status). */
  statusFor: (id: string) => RowStatus;
  /** Set the chairs needed, and add players. */
  edits: boolean;
  /** Roster names the add row suggests. */
  names: string[];
  onOpen: (id: string, tab?: CardTab) => void; onTick: (ids: string[], on: boolean) => void;
  onNeeded: (n: number | undefined) => Promise<void>;
  /** Take this empty section off the concert; absent when it may not go (comesOff). */
  onOff?: () => void;
  onAdd: (name: string, email: string, cents: number | null) => Promise<string>;
}) {
  const [adding, setAdding] = useState(false);
  const [editNeeded, setEditNeeded] = useState(false);
  const needRef = useRef<HTMLInputElement>(null);
  const ids = [...new Set(rows.map(r => r.id))];
  /** Not a section's card: the chair is in words after the name, not in front of it. */
  const arrangedRow = how !== 'section';
  const full = card.needed != null && card.people.length >= card.needed;
  function saveNeed() {
    const v = needRef.current?.value.trim() ?? '';
    setEditNeeded(false);
    const n = v === '' ? undefined : Number(v);
    if (n !== card.needed && (n == null || (Number.isInteger(n) && n >= 0))) void onNeeded(n);
  }
  return (
    <article className={`pm-sec${arrangedRow ? ' flat' : ''}`}>
      <header className="pm-sec-head">
        {ids.length > 0 && <label className="pm-tick"><TickAll ids={ids} ticked={selected} onChange={on => onTick(ids, on)} label={`Select all ${ids.length}${narrowed ? ' shown' : ''} in ${title}`} /></label>}
        <h3>{title}</h3>
        {card.name && concert && edits ? (editNeeded ? (
          <span className="pm-need" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setEditNeeded(false); } }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) saveNeed(); }}>
            <input
              ref={needRef} className="dir-input pm-needed" type="number" min={0} autoFocus aria-label={`Chairs needed in ${card.name}`}
              defaultValue={card.needed ?? ''}
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            />
            {/* A full section can still take one more. The press keeps the box's focus, so the tap lands before the box closes. */}
            <button type="button" className="pm-add" onMouseDown={e => e.preventDefault()} onClick={() => { saveNeed(); setAdding(true); }}>Add player</button>
          </span>
        ) : (
          <button className={`pm-fill ${card.needed == null ? '' : full ? 'full' : 'short'}`} onClick={() => setEditNeeded(true)} aria-label={`${card.name}: ${fillLabel(card)}. Set the chairs needed, or add a player.`}>
            {fillLabel(card)}
          </button>
        )) : <span className="pm-fill">{card.name && concert ? fillLabel(card) : card.people.length}</span>}
      </header>
      <ol className="pm-rows tick-lines">
        {rows.map(p => {
          // A doubling row is the same contract: its status is on the player's own row.
          const st = concert && (arrangedRow || !p.extraSeat) ? statusFor(p.id) : undefined;
          const who = displayName(p.name);
          return (
            <li key={`${p.id}#${p.extraSeat ?? 1}`} className={`pm-row ${openId === p.id ? 'sel' : ''}`}>
              <label className="pm-tick"><input type="checkbox" className="tick" checked={selected.has(p.id)} aria-label={`Select ${displayName(p.name)}`} onChange={e => onTick([p.id], e.target.checked)} /></label>
              <button className="pm-row-btn" onClick={() => onOpen(p.id)}>
                {!arrangedRow && <span className="pm-seat">{p.seat ?? '–'}</span>}
                {/* The space before each dot does not break: the dot stays with the word before it and never starts a line. */}
                <span className="pm-name">{how === 'first' ? who : lastFirst(p.name)}{p.where ? <small>&nbsp;· {p.where}</small> : null}{p.status === 'SubList' ? <small>&nbsp;· sub</small> : null}{p.extraSeat ? <small>&nbsp;· doubling</small> : null}{concert && p.principal && !p.where ? <small className="pm-principal">&nbsp;· Principal</small> : null}
                  {emailToConfirm(contacts[p.id]) ? <small className="pm-mail">&nbsp;· email to confirm</small> : !usableEmail(contacts[p.id]?.email) ? <small className="pm-mail">&nbsp;· no email</small> : null}</span>
                {concert && !p.extraSeat && rollTag(p.id) && <span className="pm-tag roll" title={`Roll at this concert's calls: ${rollTag(p.id)}`}>{rollTag(p.id)}</span>}
              </button>
              {st && (
                <span className="pm-status" role="group" aria-label={`${who} on this concert`}>
                  <button className={rowNeeds(st.contract) ? 'todo' : ''} onClick={() => onOpen(p.id, 'history')} aria-label={`Contract: ${st.contract}. Open ${who}'s history.`}>{st.contract}</button>
                  <button className={rowNeeds(st.paid) ? 'todo' : ''} onClick={() => onOpen(p.id, 'pay')} aria-label={`Pay: ${st.paid}. Open ${who}'s pay.`}>{st.paid}</button>
                  <button className={rowNeeds(st.yes) ? 'todo' : ''} onClick={() => onOpen(p.id, 'info')} aria-label={`${st.yes}. Open ${who}'s card.`}>{st.yes}</button>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {card.name && edits && (adding
        ? <AddRow concert={concert} section={card.name} usualFeeCents={usualFeeCents} names={names} onAdd={onAdd} onDone={() => setAdding(false)} />
        : !full && <button className="pm-add" onClick={() => setAdding(true)}>+ Add player</button>)}
      {onOff && !adding && !editNeeded && <button className="pm-add" onClick={onOff} aria-label={`Take off this concert: ${card.name}`}>Take off this concert</button>}
    </article>
  );
}

/** A box More opens on the page, not over it. It takes the focus, so the next thing read is what was asked for. */
function PageBox({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  // A box to type in inside it has asked for the focus already.
  useEffect(() => { if (!ref.current?.contains(document.activeElement)) ref.current?.focus(); }, []);
  return (
    <section ref={ref} tabIndex={-1} className="pm-box" aria-label={title}>
      <header><h3>{title}</h3><button className="dir-tool-btn" onClick={onClose}>Close</button></header>
      {children}
    </section>
  );
}

/** What each word under a name means (#row-status). */
const WordsBox = ({ edits, onClose }: { edits: boolean; onClose: () => void }) => (
  <PageBox title="What the words mean" onClose={onClose}>
    <p>Under each player on a concert are three things. Tap one to open that player there. Bold and in color means there is something {edits ? '' : 'for the office '}to do.</p>
    <dl>
      <dt>Contract</dt><dd>No contract, Not sent, Sent (waiting for the player), Signed (by the player) or Signed by both. Opens History.</dd>
      <dt>Pay</dt><dd>Not due (the contract is not signed), Unpaid, Part paid, Paid, or No total (the contract has no fee we can add up). Opens Pay.</dd>
      <dt>Yes</dt><dd>Said yes, or Has not said yes, to playing this concert. Opens Info.</dd>
      <dt>Email</dt><dd>“no email” is no address we can use. “email to confirm” is a new address from the sheet{edits ? ': open the player to use it or keep the old one' : ', waiting for the office to confirm it'}.</dd>
    </dl>
  </PageBox>
);

/** First name, Tab, Last name, Tab, Email, Tab, Fee, Enter. Saves and stays open for the next one. */
function AddRow({ concert, section, usualFeeCents, names, onAdd, onDone }: {
  concert: CalendarEvent | null; section: string; usualFeeCents?: number; names: string[];
  onAdd: (name: string, email: string, cents: number | null) => Promise<string>; onDone: () => void;
}) {
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [email, setEmail] = useState('');
  const [fee, setFee] = useState(usualFeeCents != null ? (usualFeeCents / 100).toFixed(2) : '');
  /** What the row says last: a refusal, or what was added (only then the Enter and Escape hint). */
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const listId = `pm-names-${section.replace(/\W+/g, '-')}`;
  async function submit() {
    const n = joinName(first, last), e = email.trim();
    if (!n) { onDone(); return; }
    if ([first, last, e, fee].some(refusedCell)) { setNote({ text: 'That looks like a Social Security or employer id number. The Hub never stores those.', ok: false }); return; }
    const why = nameRefusal(first, last);
    if (why) { setNote({ text: why, ok: false }); return; }
    if (e && !usableEmail(e)) { setNote({ text: 'That is not an email address. Fix it, or leave it empty.', ok: false }); return; }
    const cents = concert ? parseCentsInput(fee) : null;
    if (concert && (cents == null || cents < 0)) { setNote({ text: 'Type the fee as a dollar amount, like 250.', ok: false }); return; }
    setBusy(true);
    const said = await onAdd(n, e, cents);
    setBusy(false);
    setNote({ text: said || `Added ${displayName(n)} to ${section}.`, ok: !said || said.includes(' was on the roster') });
    setFirst(''); setLast(''); setEmail('');
    nameRef.current?.focus();
  }
  /** A roster name picked from either box's list ("Last, First") fills both. */
  const typed = (v: string, set: (v: string) => void) => {
    if (!v.includes(',') || !names.includes(v)) { set(v); return; }
    const p = parseName(v);
    setFirst(p.first); setLast(p.last);
  };
  return (
    <form className="pm-addrow" onSubmit={ev => { ev.preventDefault(); void submit(); }}
      onKeyDown={ev => { if (ev.key === 'Escape') { ev.stopPropagation(); onDone(); } }}>
      <div className="pm-addname">
        <input ref={nameRef} className="dir-input" placeholder="First name" aria-label={`New player's first name in ${section}`} autoComplete="off" list={listId} value={first} autoFocus onChange={e => typed(e.target.value, setFirst)} />
        <input className="dir-input" placeholder="Last name" aria-label={`New player's last name in ${section}`} autoComplete="off" list={listId} value={last} onChange={e => typed(e.target.value, setLast)} />
      </div>
      <datalist id={listId}>{names.map(x => <option key={x} value={x} />)}</datalist>
      <LineBox className="dir-input" inputMode="email" autoCapitalize="none" spellCheck={false} placeholder="Email" aria-label="Email" value={email} onChange={e => setEmail(e.target.value)} />
      {concert && <input className="dir-input pm-addfee" inputMode="decimal" placeholder="Fee $" aria-label="Fee in dollars" value={fee} onChange={e => setFee(e.target.value)} />}
      <button className="dir-btn dir-btn-primary" disabled={busy}>{busy ? 'Adding…' : 'Add'}</button>
      {note && <p className={`pc-note pm-addnote${note.ok ? '' : ' pc-field-err'}`} role={note.ok ? 'status' : 'alert'}>{note.text}{note.ok ? ' Enter adds the next one; Escape closes.' : ''}</p>}
    </form>
  );
}

/** A time on the sheet's own line, in the orchestra's zone. */
const sheetTime = (ms: number) => new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: ORG.timezone });

/** The sheet's state in the More menu, in small words. */
function sheetWords(link?: SheetLinkDoc): string {
  if (!link) return 'Not linked';
  if (!link.sync) return 'Linked. Waiting for the first sync';
  const day = (ms: number) => new Date(ms).toLocaleDateString('en-US', { timeZone: ORG.timezone });
  const { at, ok } = link.sync;
  const when = day(at) === day(Date.now()) ? new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: ORG.timezone }) : sheetTime(at);
  return ok ? `Linked. Last synced ${when}` : `Linked. It has a problem, ${when}`;
}

/** "Link the personnel sheet": paste the address of the TAB (open it first,
 *  so the address ends in #gid=…). The tab is registered by that gid, never
 *  its name, so renaming it later is harmless. The Hub and the tab then keep
 *  each other up to date (functions/src/sheetPush.ts). The sheet must be
 *  shared, as an Editor, with the Hub's service account (`ORG.sheetShareWith`,
 *  shown with a Copy button), and carry the workbook script
 *  (docs/aiso-sheet-sync.gs) for its edits to reach the Hub. The help is short
 *  numbered steps in plain words; a wrong address is said right under the box. */
function SheetLink({ link, onLink, shown, onShow, onClose }: {
  link?: SheetLinkDoc;
  /** Opened from More. Closed, only what is wrong is on the page (#personnel-view). */
  shown: boolean; onShow: () => void; onClose: () => void;
  onLink: (tab: { spreadsheetId: string; sheetId: number } | null) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [url, setUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(copiedTimer.current), []);
  const shareWith = ORG.sheetShareWith;
  const copyShareWith = () => {
    if (shareWith) void navigator.clipboard?.writeText(shareWith).then(() => {
      setCopied(true);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 1500);
    }, () => { /* the address is on screen to select */ });
  };
  const spreadsheetId = /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,100})/.exec(url)?.[1] ?? '';
  // The tab on screen is the one after '#'; '?gid=' can still name the tab the sheet opened on.
  const gid = (/#(?:.*&)?gid=(\d+)/.exec(url) ?? /[?&]gid=(\d+)/.exec(url))?.[1];
  const status = link?.sync;
  const when = status ? sheetTime(status.at) : '';
  // The script rings every five minutes and each ring runs a pass, so no pass
  // for QUIET_MS means it has gone quiet: said here between passes, in the pass's own words.
  const now = useMinuteTick();
  const quiet = status && !status.note.includes(QUIET_LEAD) ? quietWords(status.at, now, sheetTime) : '';
  // Open sheet: the linked tab itself, built from the link doc (the workbook id and the tab's gid), in a new browser tab.
  const sheetHref = link ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(link.spreadsheetId)}/edit${Number.isInteger(link.sheetId) ? `#gid=${link.sheetId}` : ''}` : '';
  if (!shown) {
    // A question left open in the box does not wait there for the next time.
    if (open || unlinking) { setOpen(false); setUnlinking(false); }
    const says = sheetSays(status, quiet);
    return says ? <p className={`pm-notice${status?.ok ? '' : ' bad'}`} role="status"><span>{says}</span> <button onClick={onShow}>See the sheet</button></p> : null;
  }
  const close = () => { setOpen(false); setUnlinking(false); onClose(); };
  if (link && !open) return (
    <PageBox title="Google Sheet" onClose={close}><div className="pm-sheet">
      <span><b>Linked to a Google Sheet</b>{status?.tab ? ` (tab “${status.tab}”)` : ''}. {status ? <span className={status.ok ? '' : 'pm-sheet-bad'}>{status.ok ? '' : 'Problem: '}{when}: {status.note}{quiet}</span> : 'Waiting for the first sync.'}</span>
      {unlinking ? (
        <span className="pm-sheet-ask" role="alertdialog" aria-label="Unlink the sheet">
          Unlink? The tab stops syncing with the Hub. Linking it again later starts afresh, and the Hub then takes the tab as it is.
          <button className="dir-tool-btn" autoFocus onClick={() => { void onLink(null); close(); }}>Unlink</button>
          <button className="dir-tool-btn" onClick={() => setUnlinking(false)}>Keep it linked</button>
        </span>
      ) : (
        <>
          <a className="dir-tool-btn" href={sheetHref} target="_blank" rel="noopener noreferrer" aria-label="Open sheet (opens in a new tab)">Open sheet</a>
          <button className="dir-tool-btn" onClick={() => setOpen(true)}>Change tab</button>
          <button className="dir-tool-btn" onClick={() => setUnlinking(true)}>Unlink</button>
        </>
      )}
      {status?.problems && status.problems.length > 0 && (
        <ul className="pm-sheet-problems">
          {status.problems.map((x, i) => <li key={i}>Row {x.row}: {x.why}</li>)}
        </ul>
      )}
    </div></PageBox>
  );
  return (
    <PageBox title="Link the personnel sheet" onClose={close}><form className="pm-sheet pm-sheet-form" onSubmit={e => { e.preventDefault(); if (spreadsheetId && gid) { void onLink({ spreadsheetId, sheetId: Number(gid) }); setUrl(''); close(); } }}>
      <LineBox className="dir-input" placeholder="The tab's address" aria-label="The tab's address" value={url} onChange={e => setUrl(e.target.value)} autoFocus />
      <button className="dir-btn dir-btn-primary" disabled={!spreadsheetId || !gid}>Link</button>
      {url && (!spreadsheetId || !gid) && (
        <p className="pc-field-err pm-sheet-err" role="alert">
          {!spreadsheetId ? 'That does not look like a Google Sheets address.' : 'That address does not say which tab: open the tab, then copy the address again.'}
        </p>
      )}
      <ol className="pc-note pm-sheet-steps">
        <li>
          In Google Sheets, share the sheet as an Editor with {shareWith ? (
            <><code className="pm-sheet-addr"><EmailText>{shareWith}</EmailText></code> <button type="button" className="dir-tool-btn" onClick={copyShareWith}>{copied ? 'Copied' : 'Copy'}</button></>
          ) : "the Hub's Google account"}
        </li>
        <li>Open the concert's tab and copy the web address from the top of the browser.</li>
        <li>Paste it in the box above and choose Link.</li>
        <li>For changes made in the sheet to come back to the Hub, the sheet needs the {ORG.appName} menu. Choose {ORG.appName}, then Turn on sync. No such menu? Ask the Hub's owner to add it.</li>
      </ol>
    </form></PageBox>
  );
}

/** setConcertmaster's one batch (#concertmaster): clear the others, mark (or clear) this one. */
async function concertmasterBatch(others: string[], id: string, on: boolean): Promise<void> {
  if (!db) return;
  const dbRef = db;
  const stamp = { updatedAt: Date.now(), updatedBy: currentDirectorName(), updatedByRole: currentDirectorRole() };
  await trackWrite('Concertmaster', () => {
    const b = writeBatch(dbRef);
    for (const other of others) b.update(doc(dbRef, 'personnel', other), { concertmaster: deleteField(), ...stamp });
    b.update(doc(dbRef, 'personnel', id), { concertmaster: on ? true : deleteField(), ...stamp });
    return b.commit();
  });
}

const SENT_BATCH = 15;
/** Invitations going out, kept outside the screen: leaving Personnel and coming back must not start a second run. */
let inviteRunning = false;

/**
 * Mark sent (#contract-mail): each contract moves to Sent and, for an Owner
 * or Admin, the player's office thread gets one line saying it is ready,
 * tagged with the contract so the contract's own email stands in for the
 * thread's heads-up email. A contract and its line are always in ONE batch:
 * the line never posts without the contract moving, nor the reverse, and a
 * refused batch shows in the save tray. At most SENT_BATCH contracts to a
 * batch: the rules look up each player a line is written to, and Firestore
 * refuses a whole batch that needs more than 20 lookups. The Personnel level may move a contract but not write a
 * thread (rules: isStaff), so it moves the contract only; the contract email
 * still tells the player.
 */
async function markSent(list: Contract[], events: CalendarEvent[], office: boolean, noDb: (id: string) => Promise<void>): Promise<void> {
  const going = list.filter(c => c.status === 'Draft' || c.status === 'Sent');
  if (!db) { for (const c of going) await noDb(c.id); return; } // the fixture build's in-memory writes
  if (!going.length) return;
  const dbRef = db;
  const email = office ? auth?.currentUser?.email : undefined;
  const at = Date.now();
  const byName = (currentDirectorName() ?? 'The office').slice(0, 120);
  // A fresh batch on every try: the tray's Retry runs this again, and a committed batch cannot be reused.
  const groups = Array.from({ length: Math.ceil(going.length / SENT_BATCH) }, (_, i) => going.slice(i * SENT_BATCH, (i + 1) * SENT_BATCH));
  await Promise.all(groups.map(group => trackWrite(going.length === 1 ? 'Contract sent' : 'Contracts sent', () => {
    const b = writeBatch(dbRef);
    for (const c of group) {
      // The step from Draft carries when and by whom it was sent (#contract-steps).
      b.update(doc(dbRef, 'contracts', c.id), { status: 'Sent', updatedAt: at, updatedBy: currentDirectorName(), updatedByRole: currentDirectorRole(),
        ...(c.status === 'Draft' ? { sentAt: at, sentBy: currentDirectorName() } : {}) });
      if (email && c.personnelId && c.status === 'Draft') {
        b.set(doc(collection(dbRef, 'threads', c.personnelId, 'messages')), {
          from: 'staff', text: contractReadyLine(contractLabel(c as unknown as Record<string, unknown>, events)).slice(0, 2000),
          at, byEmail: email, byName, contractId: c.id,
        });
      }
    }
    return b.commit();
  }, true)));
}
