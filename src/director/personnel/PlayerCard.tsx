import { Pick } from '../../shared/Pick';
import { LineBox } from '../../shared/LineBox';
import { NotesText } from '../../public/components/NotesText';
import { Fragment, useEffect, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from 'react';
import { ClipboardSignature, KeyRound, Mail, Pencil, Phone } from 'lucide-react';
import type { MemberEntry } from '../hooks/useMemberEntries';
import type { CalendarEvent, Contract, Payment, Personnel, PersonnelContact, PayMethod, RepertoirePiece } from '../types';
import { pieceState } from '../member/playerPage';
import { PAY_METHODS, PAY_METHOD_LABEL } from '../types';
import { formatDate, toDateStr } from '../utils';
import { displayName, firstName, parseName } from '../../shared/personName';
import { PaperCopy } from './PaperCopy';
import { telHref } from './paperCalls';
import { useModalA11y } from '../../shared/useModalA11y';
import { leaveOverlays } from '../../shared/overlayBack';
import { backdropClose } from '../../shared/backdropClose';
import { isStringBook } from '../../shared/memberView';
import { formatCents, basisSuffix, contractTotalCents, markPaidQuestion, noPaymentNote, paidCents, parseCentsInput, payMethodChoices, removePaymentQuestion, startingPayMethod, takesPayment } from './contractMoney';
import { ORG } from '../../org';
import { refusedCell, looksLikeAccount, joinName, nameRefusal } from './importPlan';
import { usableEmail, invitable, contractPill, rowStatus } from './concertRoster';
import { emailToConfirm } from './emailFromSheet';
import { cartageCents, cartageIsOneAmount, doublingCents, type DoubleSeat } from './doubling';
import { EmailText } from '../../shared/EmailText';

/**
 * One player's card (#aiso-personnel, docs/aiso-personnel-screen.md): slides
 * in over the section cards. Every field saves itself on Enter or when focus
 * leaves it; Escape puts the old value back. Writes go through the
 * manager's hooks, so the rules judge each one exactly as before.
 */

export type CardTab = 'info' | 'pay' | 'parts' | 'history';
type Tab = CardTab;

const TAX_ID = 'That looks like a Social Security or employer id number. The Hub never stores those.';
const noTaxId = (v: string) => (refusedCell(v) ? TAX_ID : null);
/** 8 to 17 bare digits that are not a phone number: a bank account's shape. */

/** A field that saves itself. `onSave` gets the trimmed text; a `check` that
 *  answers a sentence refuses the value and says why. */
function AutoField({ label, value, onSave, type = 'text', check = noTaxId, className, hint }: {
  label: string; value: string; onSave: (v: string) => void; type?: string;
  check?: (v: string) => string | null; className?: string; hint?: ReactNode;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [err, setErr] = useState('');
  function commit() {
    if (draft == null) return;
    const v = draft.trim();
    setDraft(null);
    if (v === value) return;
    const why = check(v);
    setErr(why ?? '');
    if (!why) onSave(v);
  }
  const box = {
    value: draft ?? value, 'aria-label': label, onBlur: commit,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setDraft(e.target.value); setErr(''); },
    onKeyDown: (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Enter') e.currentTarget.blur();
      if (e.key === 'Escape' && draft != null) { e.stopPropagation(); setDraft(null); setErr(''); }
    },
  };
  return (
    <label className={`pc-field ${className ?? ''}`}>
      <span className="pc-field-label">{label}</span>
      {type === 'text' || type === 'email'
        // A name or an address can be longer than the card is wide: this one wraps (#no-cut-words).
        ? <LineBox className="dir-input" inputMode={type} {...(type === 'email' ? { autoCapitalize: 'none', spellCheck: false } : {})} {...box} />
        : <input className="dir-input" type={type} {...box} />}
      {err ? <span className="pc-field-err" role="alert">{err}</span> : hint}
    </label>
  );
}

/** A field as words, for someone who only looks (#executive-view). Nothing on file, nothing shown. */
const Fact = ({ label, children }: { label: string; children: ReactNode }) => (children === '' || children == null ? null
  : <div className="pc-field"><span className="pc-field-label">{label}</span><b className="pc-fact">{typeof children === 'string' ? <EmailText>{children}</EmailText> : children}</b></div>);

export interface PlayerCardProps {
  /** The tab it opens on: a row's status opens Pay or History (#row-status). */
  initialTab?: CardTab;
  person: Personnel;
  contact: PersonnelContact | null;
  /** Their calls from today on, for the paper copy (paperCalls.ts). */
  paperCalls: CalendarEvent[];
  /** Every Hub sign-in on this roster row. One is normal; Invite removes any others. */
  signIns: MemberEntry[];
  /** The Hub's Owner: the only one the rules let remove or replace a sign-in that is in use. */
  owner?: boolean;
  /** Owner or Admin: the only levels the rules let invite or remove a sign-in. */
  office: boolean;
  /** False for the Executive Director (#executive-view): every field as words, and nothing that writes. */
  edits?: boolean;
  /** null on the whole-roster view. */
  concert: CalendarEvent | null;
  /** This concert's contract, if they are on it. */
  contract?: Contract;
  /** Every contract of theirs, any concert or season. */
  contracts: Contract[];
  /** What to say when a contract calls them to nothing (#reach), else null. */
  reachNote: (c: Contract) => string | null;
  payments: Payment[];
  saidYes: boolean;
  sections: string[];
  /** `assigned`: handed to them for this concert, not matched from their seat.
   *  `bowing`: a string book the concertmaster gets to bow (#concertmaster). */
  parts: { pieceId: string; piece: string; label: string; assigned?: true; bowing?: true }[];
  /** This concert's program, tacet placeholders out: a piece they hold no
   *  part on is listed under their parts, and why (pieceState). */
  program: Pick<RepertoirePiece, 'id' | 'title' | 'memberParts'>[];
  /** How many of this concert's part changes name them. */
  partChanges: number;
  /** A concert or service's title, for the contract list. */
  eventTitle: (id: string) => string | undefined;
  /** False while a contract sheet or form is open over the card: Escape is theirs. */
  active?: boolean;
  usualFeeCents?: number;
  /** Their extra seats on this concert (#doubling). */
  extraSeats: DoubleSeat[];
  /** The same seats once a principal has taken chair 1, as the list shows them. */
  movedSeats: DoubleSeat[];
  onAddSeat: (section: string) => void;
  onChangeSeat: (d: DoubleSeat, patch: { section?: string; seat?: number }) => void;
  onRemoveSeat: (d: DoubleSeat) => void;
  onDoublingFee: (d: DoubleSeat, cents: number) => void;
  onCartage: (cents: number) => void;
  onPerson: (patch: Partial<Personnel>) => void;
  /** A new section: the manager also moves them to its next free chair. */
  onSection: (section: string) => void;
  onContact: (patch: Partial<PersonnelContact>) => void;
  onSaidYes: (yes: boolean) => void;
  /** The sections they lead on this concert (#section-principal). */
  principalOf: string[];
  /** Their roster seat on this concert once its principals take chair 1 (`withPrincipals`). */
  concertSeat?: number;
  /** Their chair on this concert only (#concert-chair): the roster's stays as it is. */
  concertChair?: { section: string; seat?: number };
  onUsualChair: () => void;
  /** With a concert chair set, Section and Chair change that chair, never the roster. */
  onConcertChair: (patch: { section?: string; seat?: number }) => void;
  /** A typed concert chair another player on the concert holds: the line that refuses it. */
  chairTaken?: (seat: number) => string | null;
  /** Mark or clear them as a section's principal on this concert. */
  onPrincipal: (section: string, on: boolean) => void;
  /** Mark or clear them as THE concertmaster (#concertmaster): standing, one on the roster. */
  onConcertmaster: (on: boolean) => void;
  onFee: (cents: number) => void;
  onAddToConcert: (cents: number) => void;
  onTakeOff: () => void;
  onMarkPaid: () => void;
  onDeletePayment: (id: string) => void;
  onOpenContract: (c: Contract) => void;
  onNewContract: () => void;
  onMoreDetails: () => void;
  onInvite: () => Promise<string>;
  onRemoveSignIn: () => Promise<string>;
  /** Who changed what (#history), handed in so this card draws with no Firebase. */
  history?: ReactNode;
  onClose: () => void;
}

/** The local date, not UTC: an evening in Georgia is still today. */
const dateOf = (ms: number) => formatDate(toDateStr(new Date(ms)), { month: 'short', day: 'numeric', year: 'numeric' });

const HONORIFIC = /^(dr|mr|mrs|ms|mx|prof|rev|fr|sr)\.?$/i;
/** "Smith, Dr. Ann" is AS: the first given name past any title, and the surname. */
function initialsOf(name: string) {
  const { first, last } = parseName(name);
  const given = first.split(' ').find(w => w && !HONORIFIC.test(w)) ?? '';
  return `${given[0] ?? ''}${last[0] ?? ''}`.toUpperCase();
}

const TABS = [['info', 'Info'], ['pay', 'Pay'], ['parts', 'Parts'], ['history', 'History']] as const;

export function PlayerCard(props: PlayerCardProps) {
  const { person, contact, concert, contract, saidYes, onClose, edits = true } = props;
  const [tab, setTab] = useState<Tab>(props.initialTab ?? 'info');
  // A box saves when the focus leaves it, and Back moves no focus: what is half typed is saved first, as a tap on the × saves it.
  const panelRef = useModalA11y<HTMLDivElement>(() => { (document.activeElement as HTMLElement | null)?.blur(); onClose(); }, props.active ?? true, { closeOnBack: true });
  useEffect(() => {
    const page = window.location.pathname;
    // Left by a link in a note, not closed: the new page is already on top, and taking Back's entry away would pop that page.
    return () => { if (window.location.pathname !== page) leaveOverlays(); };
  }, []);
  const email = contact?.email ?? '';
  const total = contract ? contractTotalCents(contract) : null;
  const mine = contract ? props.payments.filter(p => p.contractId === contract.id) : [];
  const paid = paidCents(mine);
  /** The word on their row in the list, so the card never says another. */
  const payWord = rowStatus(contract, mine, saidYes).paid;
  const initials = initialsOf(person.name);
  /** Arrow keys move between the tabs, and focus moves with them. */
  function tabKeys(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = (TABS.findIndex(([k]) => k === tab) + step + TABS.length) % TABS.length;
    setTab(TABS[i][0]);
    e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[i]?.focus();
  }
  /** Only the office sees sign-ins (the rules), so only it is told who signs in. */
  const signedIn = props.office && props.signIns.some(m => m.passwordSet || m.googleSub);
  const sectionOptions = [...new Set([...props.sections, person.section ?? ''].filter(Boolean))];
  /** A chair for this concert only (#concert-chair): Section and Chair then edit it, not the roster. */
  const here = concert ? props.concertChair : undefined;
  const moved = concert ? <Moved from={here ? here.seat : person.seat} to={props.concertSeat} where="On this concert" /> : null;
  const { first, last } = parseName(person.name);
  /** Program pieces that give them no part on this concert (a book they only bow is not one, #concertmaster). */
  const unheld = props.program.filter(p => !props.parts.some(x => x.pieceId === p.id && !x.bowing));

  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer pc-drawer" ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={displayName(person.name)}>
        <div className="dir-drawer-handle" />
        <button className="dir-drawer-close" onClick={onClose} aria-label="Close">×</button>
        <div className="pc-head">
          <div className="pc-avatar" aria-hidden="true">{initials}</div>
          <div className="pc-who">
            {!edits ? <>
              <h2 className="pc-looks">{displayName(person.name)}</h2>
              <div className="pc-where">
                <Fact label={here ? 'Section on this concert' : 'Section'}>{(here ? here.section : person.section) || 'No section'}</Fact>
                <Fact label={here ? 'Chair on this concert' : 'Chair'}>{here ? here.seat : person.seat}</Fact>
              </div>
              {here && <p className="pc-note pc-only-here">Their usual chair is <b>{person.section || 'no section'}{person.seat != null ? `, chair ${person.seat}` : ''}</b>.</p>}
              {moved}
              {concert && contract && props.extraSeats.map(d => <Fragment key={d.n}><Fact label="Also plays in">{d.section}{d.seat != null ? `, chair ${d.seat}` : ''}</Fact><MovedSeat {...props} d={d} /></Fragment>)}
            </> : <>
            <div className="pc-names">
              <AutoField label="First name" className="pc-name" value={first}
                check={v => noTaxId(v) ?? (nameRefusal(v, last) || null)}
                onSave={v => props.onPerson({ name: joinName(v, last) })} />
              <AutoField label="Last name" className="pc-name" value={last}
                check={v => (!v ? 'Type a last name. Someone with only one name goes in this box.' : noTaxId(v) ?? (nameRefusal(first, v) || null))}
                onSave={v => props.onPerson({ name: joinName(first, v) })} />
            </div>
            <div className="pc-where">
              <label className="pc-field">
                <span className="pc-field-label">{here ? 'Section on this concert' : 'Section'}</span>
                <Pick className="dir-select" value={here ? here.section : person.section ?? ''}
                  onChange={e => (here ? props.onConcertChair({ section: e.target.value }) : props.onSection(e.target.value))}>
                  {!here && !person.section && <option value="">No section</option>}
                  {[...new Set([...(here ? [here.section] : []), ...sectionOptions])].map(s => <option key={s} value={s}>{s}</option>)}
                </Pick>
              </label>
              <AutoField key={here ? 'concert' : 'roster'} label={here ? 'Chair on this concert' : 'Chair'} type="number" className="pc-seat"
                value={(here ? here.seat : person.seat) != null ? String(here ? here.seat : person.seat) : ''}
                check={v => (v && !/^\d+$/.test(v) ? 'A chair is a whole number.' : here && v ? props.chairTaken?.(Number(v)) ?? null : null)}
                onSave={v => (here ? props.onConcertChair({ seat: v ? Number(v) : undefined }) : props.onPerson({ seat: v ? Number(v) : undefined }))} />
            </div>
            {here && (
              <p className="pc-note pc-only-here">
                These two change this concert only. Their usual chair stays <b>{person.section || 'no section'}{person.seat != null ? `, chair ${person.seat}` : ''}</b>.
                {' '}<button type="button" className="dir-link-btn" onClick={props.onUsualChair}>Back to their usual chair</button>
              </p>
            )}
            {moved}
            {concert && contract && <ExtraSeats {...props} sectionOptions={sectionOptions} />}
            </>}
          </div>
        </div>

        <div className="pc-pills">
          {concert && <span className={`pc-pill ${saidYes ? 'ok' : ''}`}>{saidYes ? 'Said yes' : 'Has not said yes'}</span>}
          {person.concertmaster && <span className="pc-pill ok">Concertmaster</span>}
          {concert && props.principalOf.map(s => <span key={s} className="pc-pill ok">Principal, {s}</span>)}
          {contract && <span className={`pc-pill ${payWord === 'Paid' ? 'ok' : ''}`}>{payWord}</span>}
          {edits && <span className={`pc-pill ${signedIn ? 'ok' : invitable(contact) ? '' : 'warn'}`}>
            {signedIn ? 'Signs in' : props.office && props.signIns.length ? 'Invited, not signed in yet'
              : emailToConfirm(contact) ? 'Email to confirm' : usableEmail(email) ? 'Can be invited' : 'No email we can use'}
          </span>}
          {person.status !== 'Contracted' && <span className="pc-pill">{person.status === 'SubList' ? 'Sub list' : 'Archived'}</span>}
        </div>

        <div className="dir-tabs pc-tabs" role="tablist" aria-label="Player card" onKeyDown={tabKeys}>
          {TABS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} tabIndex={tab === k ? 0 : -1} className={`dir-tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
        </div>

        <div className="dir-drawer-body pc-body">
          {tab === 'info' && (edits ? <InfoTab {...props} email={email} /> : <InfoFacts {...props} />)}
          {tab === 'pay' && <PayTab {...props} total={total} paid={paid} />}
          {tab === 'parts' && (
            !concert ? <p className="pc-note">Pick a concert to see the parts it gives them.</p>
              : <>
                {props.parts.length === 0 ? <p className="pc-note">No parts match {props.concertChair?.section ?? person.section ?? 'their section'}{props.concertSeat != null ? ` chair ${props.concertSeat}` : ''} on this concert yet. Parts come from the library; a part is theirs when its name matches their section, and for winds and brass their chair.</p>
                  : <>
                    {contract?.status === 'Draft' && <p className="pc-field-err">Their contract for this concert is a draft: they do not see these parts yet.{edits ? ' Mark it as sent first.' : ''}</p>}
                    {props.parts.some(p => !p.assigned && !p.bowing) && <p className="pc-note">Matched from <b>{props.concertChair?.section ?? person.section}{props.concertSeat != null ? ` · chair ${props.concertSeat}` : ''}</b>{props.concertSeat !== person.seat ? ` (${person.seat != null ? `chair ${person.seat}` : 'no chair'} on the roster; a chair for this concert or a principal mark moves it)` : ''}.{edits ? ' Change the section or chair above, and this list and the player’s own page change with it.' : ''}</p>}
                    <ul className="pc-list">{props.parts.map((p, i) => <li key={i}><b>{p.piece}</b>&nbsp;· {p.label}{p.assigned ? <small> (assigned for this concert)</small> : p.bowing ? <small> ({person.concertmaster === true && isStringBook(p) ? 'for bowing, as concertmaster' : 'to mark for the section, as principal'})</small> : null}</li>)}</ul>
                  </>}
                {/* The rest of the program, as their page shows it (pieceState): nothing posted yet, or nothing for their chair. */}
                {unheld.length > 0 && <>
                  <p className="pc-note">No part for them on {unheld.length === 1 ? 'this piece' : 'these pieces'} of the program. Their page says so too.</p>
                  <ul className="pc-list">{unheld.map(p => <li key={p.id}><b>{p.title}</b>&nbsp;· {pieceState(p, 0) === 'unposted' ? 'no parts posted yet' : `parts are posted, none for their chair.${edits ? ' If they play it, give them one under Parts.' : ''}`}</li>)}</ul>
                </>}
              </>
          )}
          {tab === 'history' && <>{props.history}<HistoryTab {...props} /></>}
        </div>
        {edits && <p className="pc-saved">Each box saves when you press Enter or leave it.</p>}
      </div>
    </div>
  );
}

/** The list shows the chair they sit in once a principal takes chair 1, so the card says why its own number is another. */
const Moved = ({ from, to, where }: { from?: number; to?: number; where: string }) => (to != null && to !== from
  ? <p className="pc-note pc-only-here">{where} they sit in chair {to}, because a principal takes chair 1.</p> : null);
const MovedSeat = ({ d, movedSeats }: PlayerCardProps & { d: DoubleSeat }) =>
  <Moved from={d.seat} to={movedSeats.find(x => x.n === d.n)?.seat} where={`In ${d.section} on this concert`} />;

/** "Also plays in": a second (or third) seat on this concert, in another
 *  section (#doubling). Each counts in that section's chairs; the doubling fee
 *  is on the Pay tab. */
function ExtraSeats(props: PlayerCardProps & { sectionOptions: string[] }) {
  const { person, extraSeats } = props;
  const taken = new Set([person.section, ...extraSeats.map(d => d.section)]);
  const free = props.sectionOptions.filter(s => !taken.has(s));
  return (
    <div className="pc-seats">
      {extraSeats.map(d => (<Fragment key={d.n}>
        <div className="pc-where">
          <label className="pc-field">
            <span className="pc-field-label">Also plays in</span>
            <Pick className="dir-select" value={d.section} onChange={e => props.onChangeSeat(d, { section: e.target.value })}>
              {[d.section, ...free].map(s => <option key={s} value={s}>{s}</option>)}
            </Pick>
          </label>
          <AutoField label="Chair" type="number" className="pc-seat" value={d.seat != null ? String(d.seat) : ''}
            check={v => (v && !/^\d+$/.test(v) ? 'A chair is a whole number.' : null)}
            onSave={v => props.onChangeSeat(d, { seat: v ? Number(v) : undefined })} />
          <button className="dir-tool-btn" onClick={() => props.onRemoveSeat(d)} aria-label={`Take ${displayName(person.name)} out of ${d.section}`} title={`Out of ${d.section}`}>×</button>
        </div>
        <MovedSeat {...props} d={d} />
      </Fragment>))}
      {free.length > 0 && (
        <label className="pc-field">
          <span className="pc-field-label">{extraSeats.length ? 'And also plays in' : 'Also plays in (doubling)'}</span>
          <Pick className="dir-select" value="" onChange={e => { if (e.target.value) props.onAddSeat(e.target.value); }}>
            <option value="">Add a section…</option>
            {free.map(s => <option key={s} value={s}>{s}</option>)}
          </Pick>
        </label>
      )}
    </div>
  );
}

/** Info for the Executive Director (#executive-view): what the fields and More details hold, as words. */
function InfoFacts({ person, contact: c, concert, saidYes, office, paperCalls }: PlayerCardProps) {
  const w9 = c?.w9Status === 'on-file' ? 'On file' : c?.w9Status === 'requested' ? 'Requested' : 'Not asked for yet';
  return (
    <>
      <Fact label="Goes by">{person.preferredName}</Fact>
      <Fact label="Instrument">{[person.instrument, ...(person.doubles ?? [])].filter(Boolean).join(', ')}</Fact>
      <Fact label="On the roster as">{person.status === 'SubList' ? 'Sub list' : person.status === 'Inactive' ? 'Archived' : 'Contracted'}</Fact>
      {concert && <Fact label={concert.title || 'This concert'}>{saidYes ? 'Said yes' : 'Has not said yes'}</Fact>}
      <Fact label="Email">{c?.email || 'None on file'}</Fact>
      <Fact label="New email from the sheet, not confirmed">{emailToConfirm(c)}</Fact>
      <Fact label="Phone">{c?.phone || 'None on file'}</Fact>
      {c?.phone && telHref(c.phone) ? <a className="pc-call" href={telHref(c.phone)}><Phone size={14} aria-hidden /> Call {firstName(person.name)}</a> : null}
      <Fact label="Mailing address">{c?.address}</Fact>
      <Fact label="Emergency contact">{[c?.emergencyName, c?.emergencyPhone].filter(Boolean).join(', ')}</Fact>
      <Fact label="Union local">{c?.unionLocal}</Fact>
      <Fact label="W-9">{w9}</Fact>
      <Fact label="How we pay them">{c?.payMethod ? PAY_METHOD_LABEL[c.payMethod] : 'Not set'}</Fact>
      <Fact label="Pay to">{c?.payHandle}</Fact>
      {person.notes?.trim() && <div className="pc-field"><span className="pc-field-label">Notes, staff only</span><NotesText text={person.notes} /></div>}
      {Object.entries(c?.extra ?? {}).map(([k, v]) => <Fact key={k} label={k}>{v}</Fact>)}
      <PaperCopy name={person.name} section={person.section} calls={paperCalls} office={office} />
    </>
  );
}

function InfoTab(props: PlayerCardProps & { email: string }) {
  const { person, contact, concert, signIns, email } = props;
  const typed = email.trim().toLowerCase();
  const member = signIns.find(m => m.email === typed) ?? signIns[0];
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  /** Inviting a new address removes every other sign-in: asked first when one is in use. */
  const replaced = signIns.filter(m => m.email !== typed);
  /** A sign-in in use is the Owner's alone to remove or replace (the rules; Grant, 2026-12-14). */
  const inUse = signIns.filter(m => m.passwordSet || m.googleSub);
  const ownerOnly = !props.owner && inUse.length > 0;
  const [replaceAsk, setReplaceAsk] = useState(false);
  const sendInvite = async () => { setReplaceAsk(false); setBusy(true); setNote(await props.onInvite()); setBusy(false); };
  const [confirmRemove, setConfirmRemove] = useState(false);
  /** Archiving someone with a sign-in asks what to do with it first. */
  const [archiveAsk, setArchiveAsk] = useState(false);
  const waiting = emailToConfirm(contact);
  return (
    <>
      <AutoField label="Email" type="email" value={email} onSave={v => props.onContact({ email: v })}
        hint={email && !usableEmail(email) ? <span className="pc-field-err">Not an email address, so no sign-in invitation can go out.</span> : null} />
      {waiting && (
        // #sheet-email: an address the sheet sent waits here; nothing is sent to it until someone chooses.
        <div className="pc-block pc-confirm" role="group" aria-label="Email from the personnel sheet">
          <p className="pc-confirm-ask">
            The sheet says <b><EmailText>{waiting}</EmailText></b>{contact?.emailFromSheetAt ? ` (${dateOf(contact.emailFromSheetAt)})` : ''}. Use it?
            {!usableEmail(waiting) && ' It is not an email address.'}
          </p>
          <div className="pc-row">
            <button className="dir-tool-btn" onClick={() => props.onContact({ email: waiting })}>Use it</button>
            <button className="dir-tool-btn" onClick={() => props.onContact({ emailFromSheet: '' })}><EmailText>{email ? `Keep ${email}` : 'Dismiss'}</EmailText></button>
          </div>
          <p className="pc-note">Nothing is sent to it, and no invitation goes out, until you choose. {email ? 'Keeping the old one puts it back on the sheet.' : 'Dismissing clears it from the sheet.'}</p>
        </div>
      )}
      <AutoField label="Phone" type="tel" value={contact?.phone ?? ''} onSave={v => props.onContact({ phone: v })} />
      {contact?.phone && telHref(contact.phone) ? <a className="pc-call" href={telHref(contact.phone)}><Phone size={14} aria-hidden /> Call {firstName(person.name)}</a> : null}
      <label className="pc-field">
        <span className="pc-field-label">How we pay them</span>
        <Pick className="dir-select" value={contact?.payMethod ?? ''} onChange={e => props.onContact({ payMethod: e.target.value as PayMethod | '' })}>
          <option value="">Not set</option>
          {payMethodChoices(PAY_METHODS, ORG.payMethods, contact?.payMethod).map(m => <option key={m} value={m}>{PAY_METHOD_LABEL[m]}</option>)}
        </Pick>
      </label>
      <AutoField label="Pay to (a handle, never a bank number)" value={contact?.payHandle ?? ''}
        check={v => (v.length > 120 ? 'Keep it under 120 characters.' : looksLikeAccount(v) ? 'That looks like an account number. Use a Zelle email or phone, or a Venmo or PayPal name.' : noTaxId(v))}
        onSave={v => props.onContact({ payHandle: v })} />
      {concert && (
        <label className="pc-check">
          <input type="checkbox" className="tick" checked={props.saidYes} onChange={e => props.onSaidYes(e.target.checked)} />
          Said yes to {concert.title || 'this concert'}
        </label>
      )}
      {concert && props.contract && [person.section, ...props.extraSeats.map(d => d.section)].filter((s): s is string => !!s?.trim()).map(s => (
        <label key={s} className="pc-check">
          <input type="checkbox" className="tick" checked={props.principalOf.includes(s)} onChange={e => props.onPrincipal(s, e.target.checked)} />
          Principal of {s} at {concert.title || 'this concert'} (takes chair 1 for this concert)
        </label>
      ))}
      {/* Standing, not per concert, and the office's alone (runsTheOffice), as invitations are. */}
      {props.office && (
        <label className="pc-check">
          <input type="checkbox" className="tick" checked={!!person.concertmaster} onChange={e => props.onConcertmaster(e.target.checked)} />
          Concertmaster: every string part of every piece on their calls, to bow and mark. Only one player at a time.
        </label>
      )}
      <label className="pc-field">
        <span className="pc-field-label">On the roster as</span>
        <Pick className="dir-select" value={person.status} onChange={e => {
          const status = e.target.value as Personnel['status'];
          if (status === 'Inactive' && props.office && signIns.length) setArchiveAsk(true);
          else props.onPerson({ status });
        }}>
          <option value="Contracted">Contracted</option>
          <option value="SubList">Sub list</option>
          <option value="Inactive">Archived</option>
        </Pick>
      </label>
      {archiveAsk && (
        <div className="pc-block pc-confirm" role="alertdialog" aria-label="Archive and their sign-in">
          <p className="pc-confirm-ask">Archive {displayName(person.name)}? They have a Hub sign-in. Remove it too, so they can no longer get in?</p>
          <div className="pc-row">
            <button className="dir-tool-btn" disabled={busy} onClick={async () => { setArchiveAsk(false); props.onPerson({ status: 'Inactive' }); setBusy(true); setNote(await props.onRemoveSignIn()); setBusy(false); }}>Archive and remove the sign-in</button>
            <button className="dir-tool-btn" onClick={() => { setArchiveAsk(false); props.onPerson({ status: 'Inactive' }); }}>Archive, keep the sign-in</button>
            <button className="dir-tool-btn" onClick={() => setArchiveAsk(false)}>Cancel</button>
          </div>
        </div>
      )}

      <div className="pc-block">
        <div className="pc-block-title"><KeyRound size={13} /> Hub sign-in</div>
        {!props.office ? <p className="pc-note">An Admin invites players to the Hub and sees who has signed in.</p> : <>
        <p className="pc-note">
          <EmailText>{!member ? 'Not invited yet. Once invited they see their calls, their parts, their contract and whether they have been paid.'
            : member.googleSub ? `Signs in as ${member.email} with Google.`
            : member.passwordSet ? `Signs in as ${member.email} with a password of their own.`
            : `Invited as ${member.email}${member.invitedAt ? ` on ${dateOf(member.invitedAt)}` : ''}. Waiting for them to choose a password.`}</EmailText>
        </p>
        {signIns.length > 1 && (
          <p className="pc-field-err" role="alert">
            This player has {signIns.length} sign-ins: <EmailText>{signIns.map(m => m.email).join(', ')}</EmailText>. Invite again from the right address to remove the others, or Remove sign-in to remove them all.
          </p>
        )}
        <div className="pc-row">
          {invitable(contact) && (
            <button className="dir-tool-btn" disabled={busy || replaceAsk} onClick={() => (!replaced.some(m => m.passwordSet || m.googleSub) ? void sendInvite()
              : props.owner ? setReplaceAsk(true) : setNote(`${displayName(person.name)} signs in as ${replaced.filter(m => m.passwordSet || m.googleSub).map(m => m.email).join(' and ')}. Only the Owner can replace a sign-in that is in use.`))}>
              <Mail size={13} /> {busy ? 'Sending…' : !member ? 'Invite to the Hub' : member.email !== typed ? 'Invite this address instead' : member.passwordSet || member.googleSub ? 'Email a new password link' : 'Send the invitation again'}
            </button>
          )}
          {member && !confirmRemove && !ownerOnly && <button className="dir-tool-btn" onClick={() => setConfirmRemove(true)}>Remove sign-in</button>}
          {member && confirmRemove && (
            <>
              <span className="pc-note">Remove the sign-in for <EmailText>{signIns.map(m => m.email).join(' and ')}</EmailText>? Their roster row and contracts stay.</span>
              <button className="dir-tool-btn" disabled={busy} onClick={async () => { setBusy(true); setNote(await props.onRemoveSignIn()); setBusy(false); setConfirmRemove(false); }}>Remove</button>
              <button className="dir-tool-btn" onClick={() => setConfirmRemove(false)}>Cancel</button>
            </>
          )}
        </div>
        {ownerOnly && <p className="pc-note">Only the Owner can remove or replace a sign-in that is in use.</p>}
        {replaceAsk && (
          <div className="pc-block pc-confirm" role="alertdialog" aria-label="Replace their sign-in">
            <p className="pc-confirm-ask">Invite <EmailText>{typed}</EmailText> instead? {displayName(person.name)} signs in as <EmailText>{replaced.map(m => m.email).join(' and ')}</EmailText>, and that sign-in is removed once the invitation is sent.</p>
            <div className="pc-row">
              <button className="dir-tool-btn" disabled={busy} onClick={() => void sendInvite()}>Invite and replace the sign-in</button>
              <button className="dir-tool-btn" onClick={() => setReplaceAsk(false)}>Cancel</button>
            </div>
          </div>
        )}
        {note && <p className="pc-note" role="status"><EmailText>{note}</EmailText></p>}
        </>}
      </div>

      <PaperCopy name={person.name} section={person.section} calls={props.paperCalls} office={props.office} />

      <button className="dir-tool-btn pc-more" onClick={props.onMoreDetails}><Pencil size={13} /> More details (instrument, address, W-9, notes{contact?.extra && Object.keys(contact.extra).length ? ', other columns from the import' : ''}…)</button>
    </>
  );
}

export function PayTab(props: PlayerCardProps & { total: number | null; paid: number }) {
  const { concert, contract, total, paid, edits = true } = props;
  const [fee, setFee] = useState(props.usualFeeCents != null ? (props.usualFeeCents / 100).toFixed(2) : '');
  const [confirmOff, setConfirmOff] = useState(false);
  const [confirmPaid, setConfirmPaid] = useState(false);
  /** The payment whose Remove was tapped: it asks before it removes. */
  const [removingPay, setRemovingPay] = useState<string | null>(null);
  const editable = edits && contract && (contract.status === 'Draft' || contract.status === 'Sent');
  const mine = contract ? props.payments.filter(p => p.contractId === contract.id) : [];
  const feeCheck = (v: string) => (parseCentsInput(v) == null || (parseCentsInput(v) ?? 0) < 0 ? 'Type a dollar amount, like 250 or 250.00.' : null);
  return (
    <>
      <p className="pc-lock">Staff only. A player sees their own fee and whether they have been paid, never anyone else's.</p>
      {concert && !contract && (
        <div className="pc-block">
          <p className="pc-note">Not on {concert.title || 'this concert'}.{edits ? ' Adding them drafts a contract for it at this fee.' : ''}</p>
          {edits && <div className="pc-row">
            <input className="dir-input pc-fee" inputMode="decimal" aria-label="Fee" value={fee} onChange={e => setFee(e.target.value)} />
            <button className="dir-btn dir-btn-primary" disabled={feeCheck(fee) != null} onClick={() => props.onAddToConcert(parseCentsInput(fee)!)}>Add to this concert</button>
          </div>}
        </div>
      )}
      {contract && (
        <div className="pc-block">
          {editable && contract.baseRateBasis === 'flat' ? (
            <AutoField label="Fee for this concert" value={(contract.baseRateCents / 100).toFixed(2)} check={feeCheck}
              onSave={v => props.onFee(parseCentsInput(v)!)} />
          ) : (
            <div className="pc-field">
              <span className="pc-field-label">Fee for this concert</span>
              <b>
                {formatCents(contract.baseRateCents)}{basisSuffix(contract.baseRateBasis)}
                {contract.baseRateQuantity != null && `\u00a0×\u00a0${contract.baseRateQuantity}`}
                {contract.baseRateBasis !== 'flat' && contract.baseRateQuantity != null && ` = ${formatCents(contract.baseRateCents * contract.baseRateQuantity)}`}
              </b>
              {edits && <span className="pc-note">{editable ? 'Change a per-service rate in the contract.' : 'A signed contract cannot be edited. To change it, void it and send a new one.'}</span>}
            </div>
          )}
          {props.extraSeats.map(d => (editable ? (
            <AutoField key={d.n} label={`Doubling on ${d.section}`} check={feeCheck}
              value={((doublingCents(contract.lineItems, d.n) ?? 0) / 100).toFixed(2)}
              onSave={v => props.onDoublingFee(d, parseCentsInput(v)!)} />
          ) : null))}
          {editable && cartageIsOneAmount(contract.lineItems) && (
            <AutoField label="Cartage (harp, percussion…)" check={feeCheck}
              value={(cartageCents(contract.lineItems) / 100).toFixed(2)}
              onSave={v => props.onCartage(parseCentsInput(v)!)} />
          )}
          {(contract.lineItems ?? []).filter(li => !editable || !(li.type === 'Doubling' && props.extraSeats.some(d => li.id === `double-${d.n}`)) && !(li.type === 'Cartage' && cartageIsOneAmount(contract.lineItems))).map(li => (
            <div key={li.id} className="pc-note">Extra: {li.type}{li.label ? ` (${li.label})` : ''}: {formatCents(li.amountCents)}{basisSuffix(li.basis)}{li.quantity != null ? `\u00a0×\u00a0${li.quantity}` : ''}</div>
          ))}
          {total != null && (contract.lineItems ?? []).length > 0 && <b>Total {formatCents(total)}</b>}
          <div className="pc-paid">
            {total == null ? <span className="pc-note">The total is not known until the contract has its number of calls.</span>
              : paid >= total && total > 0 ? <b className="pc-yes">Paid {formatCents(paid)}</b>
              : <b>{paid > 0 ? `Paid ${formatCents(paid)} of ${formatCents(total)}` : `Not paid yet · ${formatCents(total)}`}</b>}
            {total != null && paid < total && takesPayment(contract) && edits && !confirmPaid && <button className="dir-btn dir-btn-primary" onClick={() => setConfirmPaid(true)}>Mark paid</button>}
          </div>
          {total != null && paid < total && takesPayment(contract) && confirmPaid && (
            <div className="pc-row">
              <span className="pc-note">{markPaidQuestion(total - paid, displayName(props.person.name), PAY_METHOD_LABEL[startingPayMethod(PAY_METHODS, ORG.payMethods, props.contact?.payMethod)], 'today')}</span>
              <button className="dir-btn dir-btn-primary" onClick={() => { setConfirmPaid(false); props.onMarkPaid(); }}>Record it</button>
              <button className="dir-tool-btn" onClick={() => setConfirmPaid(false)}>Cancel</button>
            </div>
          )}
          {noPaymentNote(contract) && <p className="pc-note">{noPaymentNote(contract, edits)}</p>}
          {mine.map(p => (
            <div key={p.id} className="pc-row pc-payment">
              <span>{formatCents(p.amountCents)}&nbsp;· {formatDate(p.paidOn, { month: 'short', day: 'numeric' })}&nbsp;· {PAY_METHOD_LABEL[p.method]}</span>
              {!edits ? null : removingPay !== p.id ? <button className="dir-tool-btn" onClick={() => setRemovingPay(p.id)}>Remove</button> : (
                <>
                  <span className="pc-note">{removePaymentQuestion(p.amountCents, formatDate(p.paidOn, { month: 'long', day: 'numeric' }), displayName(props.person.name))}</span>
                  <button className="dir-btn dir-btn-primary" onClick={() => { setRemovingPay(null); props.onDeletePayment(p.id); }}>Remove it</button>
                  <button className="dir-tool-btn" onClick={() => setRemovingPay(null)}>Cancel</button>
                </>
              )}
            </div>
          ))}
          <div className="pc-row">
            <span className={`dir-contract-pill ${contract.status}`}>{contractPill(contract.status)}</span>
            <button className="dir-tool-btn" onClick={() => props.onOpenContract(contract)}><ClipboardSignature size={13} /> Open the contract</button>
          </div>
          {concert && edits && !confirmOff && <button className="dir-tool-btn" onClick={() => setConfirmOff(true)}>Take off this concert</button>}
          {concert && confirmOff && (
            <div className="pc-row">
              <span className="pc-note">
                {contract.status === 'Draft' ? 'Their draft contract for it is deleted' : 'Their contract for it is voided'}
                {contract.eventIds?.length ? '' : ', and it is a season contract, so that takes them off every call it covers'}. They stay on the roster.
                {mine.length > 0 && ` ${formatCents(paidCents(mine))} already paid on it stays on record.`}
                {props.partChanges > 0 && ` They hold ${props.partChanges} part ${props.partChanges === 1 ? 'change' : 'changes'} on this concert; see Parts.`}
              </span>
              <button className="dir-tool-btn" onClick={() => { setConfirmOff(false); props.onTakeOff(); }}>Take off</button>
              <button className="dir-tool-btn" onClick={() => setConfirmOff(false)}>Cancel</button>
            </div>
          )}
        </div>
      )}
      <div className="pc-block">
        <div className="pc-block-title">All their contracts</div>
        {props.contracts.length === 0 && <p className="pc-note">None on file.</p>}
        {[...props.contracts].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)).map(c => (
          <button key={c.id} className="dir-pers-contract dir-pers-contract-open" onClick={() => props.onOpenContract(c)}>
            <div className="dir-pers-contract-head">
              <span className={`dir-contract-pill ${c.status}`}>{contractPill(c.status)}</span>
              <span>{c.eventIds?.length ? c.eventIds.map(id => props.eventTitle(id) ?? 'A call no longer on the calendar').join(', ') : 'Season'}{c.startDate ? `\u00a0· ${formatDate(c.startDate, { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}</span>
            </div>
            {props.reachNote(c) && <span className="pc-field-err">{props.reachNote(c)}</span>}
          </button>
        ))}
        {edits && <button className="dir-tool-btn" onClick={props.onNewContract}><ClipboardSignature size={13} /> New contract</button>}
      </div>
    </>
  );
}

/** What the records already say happened, newest first. Field-by-field
 *  changes arrive with the sheet link, which is what writes them. */
function HistoryTab({ person, contracts, payments, signIns }: PlayerCardProps) {
  const rows: { at: number; what: string; who?: string }[] = [];
  if (person.updatedAt) rows.push({ at: person.updatedAt, what: 'Roster record changed', who: person.updatedBy });
  for (const c of contracts) {
    if (c.createdAt) rows.push({ at: c.createdAt, what: `Contract drafted: ${c.position}`, who: c.createdBy });
    if (c.sentAt) rows.push({ at: c.sentAt, what: 'Contract sent', who: c.sentBy });
    if (c.signedAt) rows.push({ at: c.signedAt, what: 'Signed the contract', who: c.recordedBy && `recorded by ${c.recordedBy}` });
    if (c.countersignedAt) rows.push({ at: c.countersignedAt, what: 'Contract countersigned', who: c.countersignedBy });
    // A contract voided before the step was stamped has only its last save.
    const voidedAt = c.voidedAt ?? c.updatedAt;
    if (c.status === 'Void' && voidedAt) rows.push({ at: voidedAt, what: 'Contract voided', who: c.voidedAt ? c.voidedBy : c.updatedBy });
  }
  for (const p of payments) rows.push({ at: Date.parse(`${p.paidOn}T12:00:00`), what: `Paid ${formatCents(p.amountCents)} by ${PAY_METHOD_LABEL[p.method]}`, who: p.updatedBy });
  for (const m of signIns) if (m.invitedAt) rows.push({ at: m.invitedAt, what: `Invited to sign in to the Hub as ${m.email}` });
  rows.sort((a, b) => b.at - a.at);
  if (!rows.length) return <p className="pc-note">Nothing recorded yet.</p>;
  return (
    <ul className="pc-list pc-history">
      {rows.map((r, i) => <li key={i}><b><EmailText>{r.what}</EmailText></b><span>{[r.who, dateOf(r.at)].filter(Boolean).join('\u00a0· ')}</span></li>)}
    </ul>
  );
}
