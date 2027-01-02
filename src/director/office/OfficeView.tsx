import { LineBox } from '../../shared/LineBox';
import { Pick } from '../../shared/Pick';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Ellipsis, Link2, MessageSquarePlus, Send as SendIcon } from 'lucide-react';
import { usePersonnel } from '../hooks/usePersonnel';
import { usePersonnelContacts } from '../hooks/usePersonnelContacts';
import { useMemberEntries } from '../hooks/useMemberEntries';
import { useContracts } from '../hooks/useContracts';
import { useEvents } from '../hooks/useEvents';
import { useConcertPersonnel } from '../hooks/useConcertPersonnel';
import { currentDirectorEmail } from '../currentDirector';
import { displayName, lastFirst } from '../../shared/personName';
import { fmtShortDate } from '../../shared/dates';
import { callsUntil, orgClock } from '../../shared/memberView';
import { nextConcert, playersCalled } from '../personnel/personnelOrder';
import { sectionDoublers } from '../personnel/doubling';
import { ORG } from '../../org';
import type { CalendarEvent } from '../types';
import { MenuRound, PersonnelMenu } from '../personnel/PersonnelMenu';
import '../personnel/personnel.css'; // More's own look: Messages can be the first screen opened
import { ThreadPanel } from './ThreadPanel';
import { EmailTick } from './EmailTick';
import { OfficeAlertsHint } from './OfficeAlerts';
import { DraftsList } from '../components/DraftsList';
import { listDrafts, putDraft, dropDraft, newDraftId, draftPreview, type Draft } from '../drafts';
import { draftAge } from '../assignments/assignmentDraft';
import { fmtAt as when, useBroadcastTo, useBroadcasts, useMailLeft, useSectionLinks, useThread, useThreads, type Load } from './useOffice';
import { useMinuteTick } from '../hooks/useAnnouncements';
import { WhenCard, SendWhen } from '../components/WhenFields';
import { deviceElsewhere, fmtWhen, momentOf, tomorrowMorning } from '../../shared/whenPick';
import { ask, registerOverlayClose } from '../../shared/overlayBack';
import { keepTimes } from '../utils';
import {
  BODY_MAX, DAILY_MAIL_CAP, SUBJECT_MAX, TAX_ID_WORDS, broadcastPill, callChangeSubject, contractedSections, hasTaxId, linkOk, officeDraftKey, chosenPlayers, inboxRows, previewReach, sentCount, rowLabel, messageQuestion, newestLine,
  staffUnread, tally, type Audience, type Broadcast, type ThreadSummary,
} from './officeCore';
import './office.css';
import { GrowTextarea } from '../../shared/GrowTextarea';
import { EmailText } from '../../shared/EmailText';

/**
 * Messages in a personnel org (#messages): everything the office says to players.
 *   Conversations  ONE shared inbox, a thread per player, answered by any Owner
 *               or Director (the Requests pattern, not one inbox per person),
 *               with every message to many as a row that opens it in Sent.
 *   Write       a tracked message to everyone, a section, one call's
 *               players, or one player. It goes on each player's page. `eventId`
 *               (from a changed call's "Write to the players on this call")
 *               opens it on that call.
 *   Sent        what went out, from whom, and for each player: sent (on their
 *               page), or how the email did.
 *   Under More:
 *   Chat links  one optional WhatsApp/WeChat/GroupMe link per section.
 *   Website form  the public Contact Us inbox (the school's MessagesView), unchanged.
 * Nothing sends by itself: a broadcast is a press, nobody is emailed unless
 * the box is ticked for that message (#email-opt-in), and the Hub never relays a
 * conversation between players (there is no group chat, on purpose).
 */
type Pane = 'inbox' | 'write' | 'sent' | 'links' | 'form';
const PANES: { id: Pane; label: string }[] = [
  { id: 'inbox', label: 'Conversations' }, { id: 'write', label: 'Write to players' }, { id: 'sent', label: 'Sent' },
];
/** The two nobody opens every day, under More. */
const MORE: typeof PANES = [{ id: 'links', label: 'Chat links' }, { id: 'form', label: 'Website form' }];

/** `formNew`: website messages nobody has opened, the number the menu and Today count too. */
export default function OfficeView({ form, formNew = 0, eventId }: { form?: ReactNode; formNew?: number; eventId?: string }) {
  const [pane, setPane] = useState<Pane>(eventId ? 'write' : 'inbox');
  const [sentId, setSentId] = useState<string | null>(null); // the message to open Sent on
  // Counts the taps on a tab: a tap on Conversations with one open starts the list again.
  // Words typed in the open one are kept (ThreadPanel's draft).
  const [visit, setVisit] = useState(0);
  const { threads, markRead, load } = useThreads();
  // Back from a message opened out of Conversations returns there.
  useEffect(() => (sentId ? registerOverlayClose(() => { setSentId(null); setPane('inbox'); }) : undefined), [sentId]);
  const { events } = useEvents();
  const unread = threads.filter(staffUnread).length;
  const go = (id: Pane) => { setSentId(null); setPane(id); setVisit(v => v + 1); };
  const under = MORE.find(p => p.id === pane);
  return (
    <div className="off-wrap">
      <div className="pm-tools off-panes">
        <div role="tablist" aria-label="Messages">
          {PANES.map(p => (
            <button key={p.id} role="tab" aria-selected={pane === p.id} className={`dir-tab ${pane === p.id ? 'active' : ''}`} onClick={() => go(p.id)}>
              {p.label}{p.id === 'inbox' && unread > 0 ? <span className="off-badge">{unread}</span> : null}
            </button>
          ))}
        </div>
        <PersonnelMenu icon={<Ellipsis size={17} />} label={under ? `More: ${under.label}` : 'More'} on={!!under}
          badge={formNew > 0 ? <span className="off-badge">{formNew}<span className="off-sr"> new from the website form</span></span> : null}>
          {MORE.filter(p => p.id !== 'form' || form).map(p => (
            <MenuRound key={p.id} label={p.label} n={p.id === 'form' && formNew > 0 ? `${formNew} new` : undefined} on={pane === p.id} onPick={() => go(p.id)} />
          ))}
        </PersonnelMenu>
      </div>
      {pane === 'inbox' && <Inbox key={visit} threads={threads} markRead={markRead} load={load} events={events} onWrite={() => setPane('write')} onSent={id => { setSentId(id); setPane('sent'); }} />}
      {pane === 'write' && <Write onSent={() => { setSentId(null); setPane('sent'); }} events={events} callId={eventId} />}
      {pane === 'sent' && <Sent events={events} openId={sentId} />}
      {pane === 'links' && <ChatLinks />}
      {pane === 'form' && form}
    </div>
  );
}

/** Who sent a message, and to whom, is never a preview: it shows whole (#no-cut-words). In a
 *  Conversations row that means not `off-row-sub`, which a phone cuts at two lines. */
const WHOLE = { display: 'block', margin: 0, whiteSpace: 'normal', overflowWrap: 'anywhere' } as const;

/* ── Inbox ─────────────────────────────────────────────── */

function Inbox({ threads, markRead, load, events, onWrite, onSent }: {
  threads: ThreadSummary[]; markRead: (t: ThreadSummary) => void; load: Load; events: CalendarEvent[]; onWrite: () => void; onSent: (id: string) => void;
}) {
  const { broadcasts, load: sentLoad } = useBroadcasts();
  const { rows, groupOnly } = inboxRows(threads, broadcasts);
  const mine = currentDirectorEmail();
  const { personnel } = usePersonnel();
  const { members } = useMemberEntries();
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => (open ? registerOverlayClose(() => setOpen(null)) : undefined), [open]);
  const [picking, setPicking] = useState(false);
  const known = new Set(rows.flatMap(r => ('thread' in r ? [r.thread.personnelId] : [])));
  const nameOf = (id: string) => personnel.find(p => p.id === id)?.name ?? threads.find(t => t.personnelId === id)?.name ?? 'Player';
  const signedIn = (id: string) => members.some(m => m.personnelId === id && m.passwordSet);

  if (open) {
    const t = threads.find(x => x.personnelId === open);
    return <Conversation id={open} name={nameOf(open)} thread={t} signedIn={signedIn(open)} onBack={() => setOpen(null)} markRead={markRead} />;
  }
  const threadRow = (t: ThreadSummary) => (
    <button key={t.personnelId} className={`off-row ${staffUnread(t) ? 'unread' : ''}`} onClick={() => setOpen(t.personnelId)}>
      <span className="off-row-main">
        <span className="off-row-title" style={{ display: 'block' }}>{nameOf(t.personnelId)}</span>
        <span className="off-row-sub" style={{ display: 'block' }}>{t.lastFrom === 'staff' ? 'Office: ' : ''}{newestLine(t.lastText)}</span>
      </span>
      <span className="off-when">{when(t.lastAt)}</span>
      {staffUnread(t) && <span className="off-dot" aria-label="Unread" />}
    </button>
  );
  return (
    <div className="off-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <p className="off-hint" style={{ margin: 0 }}>Players write to the office from their own page. Every admin can read and answer.</p>
        <button className="dir-tool-btn" style={{ minHeight: 44 }} onClick={() => setPicking(p => !p)}><MessageSquarePlus size={15} /> New</button>
      </div>
      {picking && (
        <div style={{ marginTop: 8 }}>
          <label className="off-label" htmlFor="off-new">Message one player</label>
          <Pick id="off-new" className="dir-select off-field" defaultValue="" onChange={e => { if (e.target.value) { setOpen(e.target.value); setPicking(false); } }}>
            <option value="">Choose a player…</option>
            {personnel.filter(p => p.status !== 'Inactive' && !known.has(p.id)).sort((a, b) => lastFirst(a.name).localeCompare(lastFirst(b.name)))
              .map(p => <option key={p.id} value={p.id}>{lastFirst(p.name)}</option>)}
          </Pick>
          <p className="off-hint">To reach many at once, <button className="dir-link-btn" onClick={onWrite}>write to players</button> instead.</p>
        </div>
      )}
      <OfficeAlertsHint />
      {load === 'failed' && <p role="alert" className="off-hint off-warn">Conversations did not load. The Hub keeps trying.</p>}
      {sentLoad === 'failed' && <p role="alert" className="off-hint off-warn">Sent messages did not load. The Hub keeps trying.</p>}
      {(load === 'loading' || sentLoad === 'loading') && rows.length === 0 && groupOnly.length === 0 && <p className="dir-loading" role="status">Loading…</p>}
      {load === 'ok' && sentLoad === 'ok' && rows.length === 0 && groupOnly.length === 0 && !picking && <p className="off-hint" style={{ marginTop: 12 }}>No conversations yet.</p>}
      {rows.map(r => ('thread' in r ? threadRow(r.thread) : (
        <button key={`sent-${r.sent.id}`} className="off-row" onClick={() => onSent(r.sent.id)}>
          <span className="off-row-main">
            <span className="off-row-title" style={{ display: 'block' }}>{r.sent.subject}</span>
            <span className="off-hint" style={WHOLE}>Sent by {r.sent.byEmail === mine ? 'you' : <EmailText>{r.sent.byEmail}</EmailText>} to {sentTo(r.sent, events, nameOf)} ({sentCount(r.sent)} player{sentCount(r.sent) === 1 ? '' : 's'})</span>
          </span>
          <span className="off-when">{when(r.at)}</span>
        </button>
      )))}
      {groupOnly.length > 0 && <>
        <h3 className="off-label" style={{ marginTop: 20 }}>No conversation yet, only messages sent to them</h3>
        {groupOnly.map(threadRow)}
      </>}
    </div>
  );
}

function Conversation({ id, name, thread, signedIn, onBack, markRead }: {
  id: string; name: string; thread?: ThreadSummary; signedIn: boolean; onBack: () => void; markRead: (t: ThreadSummary) => void;
}) {
  const { messages, send, failed, loading } = useThread(id, 'staff');
  const noMail = useMailLeft() === 0;
  // Opening a thread marks it read for the whole office (and again if a reply lands while it is open).
  useEffect(() => { if (thread && staffUnread(thread)) markRead(thread); }, [thread, markRead]);
  return (
    <div className="off-card">
      {/* Opening a thread replaces the list, so focus starts here rather
          than falling to the page. */}
      <button className="dir-tool-btn" onClick={onBack} autoFocus>‹ Conversations</button>
      <h2 style={{ fontSize: 18, margin: '10px 0 0' }}>{displayName(name)}</h2>
      {!signedIn && <p className="off-hint off-warn">{displayName(name)} has not set up sign-in yet, so will not see this. Invite them from Personnel, or email them.</p>}
      <ThreadPanel messages={messages} mine="staff" onSend={send} draftKey={officeDraftKey(id)}
        placeholder="Write to the player." empty={failed ? 'These messages did not load. Go back and open this again.' : loading ? 'Loading…' : 'No messages yet.'}
        emailLabel={signedIn ? 'Also email them that they have a message' : undefined}
        emailFull={noMail}
        emailHint="The email does not show the message. Without this, they see it the next time they open the Hub." />
      <p className="off-hint">Every admin can read this conversation.</p>
    </div>
  );
}

/* ── Write a broadcast ─────────────────────────────────── */

/** "Rehearsal, Sat, Jan 9" or "New Year's Concert, Sun, Jan 3". */
const callName = (e: Pick<CalendarEvent, 'title' | 'type' | 'date'>) => `${e.title?.trim() || e.type}, ${fmtShortDate(e.date)}`;

/** A message to players not yet sent, kept on this device (#drafts). The send
 *  time (#send-later) is optional: drafts kept before it had none. */
interface BroadcastDraft {
  audience: Audience; section: string; personnelId: string; eventId: string; subject: string; body: string;
  later?: boolean; sendDate?: string; sendTime?: string;
}

/** Send times typed on Write are the org's wall clock (#send-later). */
const TZ = ORG.timezone;
/** Only where the server sends later: its sweep needs Cloud Scheduler (#385). */
const CAN_LATER = ORG.features.sendLater === true;

function Write({ onSent, events, callId }: { onSent: () => void; events: CalendarEvent[]; callId?: string }) {
  const { personnel } = usePersonnel();
  const { contacts } = usePersonnelContacts();
  const { members } = useMemberEntries();
  const { contracts } = useContracts();
  const { concertDocs } = useConcertPersonnel();
  const { send } = useBroadcasts();
  // Every change is kept as a draft as it is typed (#drafts). Opening Write
  // carries on from the newest one, unless a changed call's button opened it
  // on that call; the others wait in the list above the form.
  const owner = currentDirectorEmail();
  const [resume] = useState(() => (callId ? null : listDrafts<BroadcastDraft>('broadcast', owner)[0] ?? null));
  const [draftId, setDraftId] = useState(() => resume?.id ?? newDraftId());
  const [touched, setTouched] = useState(!!resume); // a seeded call message is no draft until typed in
  const [, setDraftsRead] = useState(0);
  const [audience, setAudience] = useState<Audience>(resume?.data.audience ?? (callId ? 'call' : 'all'));
  const [section, setSection] = useState(resume?.data.section ?? '');
  const [personnelId, setPersonnelId] = useState(resume?.data.personnelId ?? '');
  const [eventId, setEventId] = useState(resume?.data.eventId ?? callId ?? '');
  const [subject, setSubject] = useState(resume?.data.subject ?? '');
  const [body, setBody] = useState(resume?.data.body ?? '');
  // Off for every message, and not in the draft: only a tick made now emails (#email-opt-in).
  const [email, setEmail] = useState(false);
  // Send later (#send-later): Now, or a date and time in the org's zone.
  const [later, setLaterOn] = useState(CAN_LATER && (resume?.data.later ?? false));
  const [sendDate, setSendDate] = useState(resume?.data.sendDate ?? '');
  const [sendTime, setSendTime] = useState(resume?.data.sendTime ?? '');
  function setLater(on: boolean) {
    setLaterOn(on);
    setTouched(true);
    if (!on) { setSendDate(''); setSendTime(''); return; }
    if (!sendDate) { const t = tomorrowMorning(Date.now(), TZ); setSendDate(t.date); setSendTime(t.time); }
  }
  const draftJson = JSON.stringify({ audience, section, personnelId, eventId, subject, body, later, sendDate, sendTime });
  useEffect(() => {
    if (!touched) return;
    const d = JSON.parse(draftJson) as BroadcastDraft;
    if (d.subject.trim() || d.body.trim()) putDraft('broadcast', owner, draftId, d);
    else dropDraft('broadcast', owner, draftId);
  }, [touched, draftJson, owner, draftId]);
  const others = listDrafts<BroadcastDraft>('broadcast', owner).filter(d => d.id !== draftId);
  /** Swap the form to another draft (this one is already kept) or, with none, a blank message. */
  function load(d: Draft<BroadcastDraft> | null) {
    setDraftId(d?.id ?? newDraftId());
    setTouched(!!d);
    setAudience(d?.data.audience ?? 'all');
    setSection(d?.data.section ?? '');
    setPersonnelId(d?.data.personnelId ?? '');
    setEventId(d?.data.eventId ?? '');
    setSubject(d?.data.subject ?? '');
    setBody(d?.data.body ?? '');
    setLaterOn(CAN_LATER && (d?.data.later ?? false));
    setSendDate(d?.data.sendDate ?? '');
    setSendTime(d?.data.sendTime ?? '');
    setEmail(false);
    setFailed(false);
    setTaxId(false);
  }
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [taxId, setTaxId] = useState(false);
  // A changed call's button opens here on that call: what changed, as the
  // subject, and its change note to start from. Nothing sends until Send.
  const [seeded, setSeeded] = useState(!callId);
  const seed = callId ? events.find(e => e.id === callId) : undefined;
  if (!seeded && seed) {
    setSeeded(true);
    setSubject(callChangeSubject(seed, fmtShortDate(seed.date)));
    setBody(`Hi {name},\n\n${seed.changeNote?.trim() || (seed.status === 'Cancelled' ? 'This call is cancelled.' : '')}`);
  }
  const today = orgClock(ORG.timezone).today;
  // The calendar the players' own pages read (today to callsUntil): the
  // function asks the same window, so the preview and the send agree.
  const ahead = useMemo(() => events.filter(e => e.date >= today && e.date <= callsUntil(today)), [events, today]);
  const call = events.find(e => e.id === eventId);
  const calls = useMemo(() => (call && !ahead.includes(call) ? [call, ...ahead] : ahead), [ahead, call]);
  const also = useMemo(() => {
    if (audience === 'call') return call ? playersCalled(contracts, call, [...ahead.filter(e => e.id !== call.id), call]) : new Set<string>();
    if (audience !== 'section') return new Set<string>();
    const next = nextConcert(ahead, today);
    return sectionDoublers(next ? concertDocs.find(d => d.id === next.id)?.doubles : [], section);
  }, [audience, call, contracts, ahead, today, concertDocs, section]);
  const sections = useMemo(() => contractedSections(personnel), [personnel]);
  const req = useMemo(() => ({ audience, section, personnelId, eventId }), [audience, section, personnelId, eventId]);
  const reach = useMemo(() => previewReach(req, personnel, id => contacts[id]?.email, also), [req, personnel, contacts, also]);
  const players = useMemo(() => chosenPlayers(req, personnel, also), [req, personnel, also]);
  // No sign-in yet, so no page to read it on: the form says how many.
  const cannotRead = players.filter(p => !members.some(m => m.personnelId === p.id && m.passwordSet)).length;
  const target = audience === 'all' ? 'all contracted players' : audience === 'section' ? (section || 'a section')
    : audience === 'call' ? (call ? `players on ${callName(call)}` : 'one call') : (personnel.find(p => p.id === personnelId)?.name ?? 'one player');
  const picked = audience === 'all' || !!(audience === 'section' ? section : audience === 'call' ? call : personnelId);
  const mails = email && reach.send > 0;
  // The function emails everyone or no one: over what is left, nobody.
  // A message set to send later meets the count of the day it goes out on.
  const left = useMailLeft();
  const tooMany = mails && !later && picked && left !== null && reach.send > left;
  const tick = useMinuteTick();
  const sendAt = later ? momentOf(sendDate, sendTime, TZ) : undefined;
  const timeOk = !later || (sendAt !== undefined && sendAt > tick);
  const ready = subject.trim() && body.trim() && picked && players.length > 0 && !tooMany && timeOk;
  const whenWords = !later ? 'Goes out when you press Send.'
    : sendAt === undefined ? 'Pick a date and time to send it.'
    : sendAt <= tick ? 'That time has passed. Pick a later one, or tick Send now.'
    : `Goes out ${fmtWhen(sendAt, TZ, deviceElsewhere(TZ))}. You can cancel it under Sent until then.${mails ? " If the day's emails are used up at that time, it still goes on the Hub, nobody is emailed, and Sent says so." : ''}`;

  async function go() {
    // A message cannot be unsent; a tax number never goes out in one.
    if (hasTaxId(`${subject}\n${body}`)) { setTaxId(true); return; }
    const at = later ? momentOf(sendDate, sendTime, TZ) : undefined;
    if (later && (at === undefined || at <= Date.now())) return;
    if (!(await ask(messageQuestion(players.length, mails ? reach.send : 0, target, at ? fmtWhen(at, TZ, deviceElsewhere(TZ)) : undefined), 'Send'))) return;
    setBusy(true); setFailed(false);
    const ok = await send({
      audience, subject, body, sendAt: at, email: mails,
      section: audience === 'section' ? section : undefined,
      personnelId: audience === 'person' ? personnelId : undefined,
      eventId: audience === 'call' ? eventId : undefined,
    }, reach);
    setBusy(false);
    if (ok) { dropDraft('broadcast', owner, draftId); load(null); onSent(); } else setFailed(true);
  }

  return (
    <div className="off-card">
      <DraftsList
        label="Other drafts"
        items={others.map(d => ({
          id: d.id,
          title: d.data.subject.trim() || 'No subject',
          sub: `Saved ${draftAge(d.savedAt)}`,
          preview: draftPreview(d.data.body),
        }))}
        onOpen={id => load(others.find(d => d.id === id) ?? null)}
        onDelete={id => { dropDraft('broadcast', owner, id); setDraftsRead(n => n + 1); }}
      />
      {(subject.trim() || body.trim()) && (
        <button className="dir-tool-btn" style={{ minHeight: 44, marginBottom: 8 }} onClick={() => load(null)}>
          <MessageSquarePlus size={15} /> New message
        </button>
      )}
      <label className="off-label" htmlFor="off-aud">Send to</label>
      <Pick id="off-aud" className="dir-select off-field" value={audience} onChange={e => setAudience(e.target.value as Audience)}>
        <option value="all">All contracted players</option>
        <option value="section">One section</option>
        <option value="call">Players on one call (subs included)</option>
        <option value="person">One player</option>
      </Pick>
      {audience === 'all' && <p className="off-hint">Not the sub list.</p>}
      {audience === 'section' && (
        <Pick aria-label="Section" className="dir-select off-field" style={{ marginTop: 8 }} value={section} onChange={e => setSection(e.target.value)}>
          <option value="">Choose a section…</option>
          {sections.map(s => <option key={s} value={s}>{s}</option>)}
        </Pick>
      )}
      {audience === 'call' && (
        <Pick aria-label="Call" className="dir-select off-field" style={{ marginTop: 8 }} value={eventId} onChange={e => setEventId(e.target.value)}>
          <option value="">Choose a concert or rehearsal…</option>
          {calls.map(e => <option key={e.id} value={e.id}>{callName(e)}{e.status === 'Cancelled' ? ' (cancelled)' : ''}</option>)}
        </Pick>
      )}
      {audience === 'person' && (
        <Pick aria-label="Player" className="dir-select off-field" style={{ marginTop: 8 }} value={personnelId} onChange={e => setPersonnelId(e.target.value)}>
          <option value="">Choose a player…</option>
          {personnel.filter(p => p.status !== 'Inactive').sort((a, b) => lastFirst(a.name).localeCompare(lastFirst(b.name))).map(p => <option key={p.id} value={p.id}>{lastFirst(p.name)}</option>)}
        </Pick>
      )}
      <label className="off-label" htmlFor="off-subject">Subject</label>
      <LineBox id="off-subject" className="dir-input off-field" maxLength={SUBJECT_MAX} value={subject} onChange={e => { setSubject(e.target.value); setTaxId(false); setTouched(true); }} />
      <label className="off-label" htmlFor="off-body">Message</label>
      <GrowTextarea id="off-body" className="dir-input off-field" rows={7} maxLength={BODY_MAX} value={body} onChange={e => { setBody(e.target.value); setTaxId(false); setTouched(true); }} placeholder="Hi {name}, …" />
      <p className="off-hint">{body.length} / {BODY_MAX}. Write {'{name}'} to greet each player by name. It goes on each player’s page in the Hub, under Messages, and they answer there.{touched && (subject.trim() || body.trim()) ? ' Draft saved on this device.' : ''}</p>
      <p className="off-hint" aria-live="polite">
        {picked && <><strong>Goes to {players.length} player{players.length === 1 ? '' : 's'}</strong>. {cannotRead > 0 && `${cannotRead} of them ${cannotRead === 1 ? 'has' : 'have'} not set up sign-in yet, so will not see it until they do. `}</>}
        {audience === 'section' && section && also.size > 0 && <>This includes {also.size} with an extra seat in {section} on the next concert. </>}
        {audience === 'call' && call && <>Everyone the call’s contracts call, subs included. A draft contract calls nobody. </>}
      </p>
      <EmailTick label="Also email them that they have a message" on={email} onChange={setEmail} disabled={picked && reach.send === 0}>
        {picked && reach.send === 0 ? 'Nobody chosen has an email on file.' : <>
          {email && picked ? <><strong>Emails {reach.send} player{reach.send === 1 ? '' : 's'}</strong>{reach.noAddress ? `; ${reach.noAddress} with no email on file will not get one` : ''}{reach.shared ? `; ${reach.shared} on an address another player shares get that one email` : ''}. </> : 'Unticked, nobody is emailed. '}
          The email does not show the message or its subject.
          {email && left !== null && <> <strong>{left} of {DAILY_MAIL_CAP} emails left today.</strong></>}
        </>}
      </EmailTick>
      {tooMany && <p role="alert" className="off-hint off-warn">This needs {reach.send} emails and {left} {left === 1 ? 'is' : 'are'} left today. Untick the email to send it on the Hub now{CAN_LATER ? ', or send it later' : ''}.</p>}
      {CAN_LATER && (
        <WhenCard summary={whenWords}>
          <SendWhen verb="Send" later={later} date={sendDate} time={sendTime} onLater={setLater}
            onDate={v => { setSendDate(v); setTouched(true); }} onTime={v => { setSendTime(v); setTouched(true); }} />
        </WhenCard>
      )}
      <button className="dir-btn dir-btn-primary off-send" disabled={!ready || busy} onClick={() => { void go(); }}>
        <SendIcon size={15} /> {busy ? (later ? 'Scheduling…' : 'Sending…') : later ? 'Schedule' : 'Send'}
      </button>
      {failed && <p role="alert" className="off-hint off-warn">That did not send. Check your connection and try again.</p>}
      {taxId && <p role="alert" className="off-hint off-warn">{TAX_ID_WORDS}</p>}
      <p className="off-hint">Keep pay amounts and private details out of this message. Write to the player under Conversations for those.</p>
    </div>
  );
}

/** Who a message to players went to, in words. */
function sentTo(b: Broadcast, events: CalendarEvent[], nameOf: (id: string) => string): string {
  if (b.audience === 'all') return 'all contracted players';
  if (b.audience === 'section') return b.section ?? 'one section';
  if (b.audience === 'person') return b.personnelId ? displayName(nameOf(b.personnelId)) : 'one player';
  const call = events.find(e => e.id === b.eventId);
  return call ? `players on ${callName(call)}` : 'players on one call';
}

/* ── Sent ──────────────────────────────────────────────── */

function Sent({ events, openId }: { events: CalendarEvent[]; openId: string | null }) {
  const { broadcasts, cancel, load } = useBroadcasts();
  const { personnel } = usePersonnel();
  const nameOf = (id: string) => personnel.find(p => p.id === id)?.name ?? 'one player';
  const [open, setOpen] = useState<string | null>(openId);
  const rows = useBroadcastTo(open);
  const mine = currentDirectorEmail();
  const now = useMinuteTick(); // a scheduled message turns to Waiting at its time
  const [cancelFailed, setCancelFailed] = useState<string | null>(null);
  async function cancelOne(b: Broadcast) {
    if (!(await ask(`Cancel “${b.subject}”? It will not be sent.`, 'Cancel it', 'Keep it'))) return;
    setCancelFailed(null);
    if (!(await cancel(b.id))) setCancelFailed(b.id);
  }
  return (
    <div className="off-card">
      <p className="off-hint" style={{ marginTop: 0 }}>The last 30 messages sent from Write to players, newest first. “Sent” means it is on the player’s page in the Hub. “Emailed” means an email left the Hub. Tap one to see who got it. The Hub cannot tell if the player read it.</p>
      {load === 'failed' && <p role="alert" className="off-hint off-warn">Sent messages did not load. The Hub keeps trying.</p>}
      {load === 'loading' && broadcasts.length === 0 && <p className="dir-loading" role="status">Loading…</p>}
      {load === 'ok' && broadcasts.length === 0 && <p className="off-hint">Nothing sent yet.</p>}
      {broadcasts.map((b: Broadcast) => {
        const pill = broadcastPill(b, now);
        // Waiting for its time, and nothing has claimed it: it can still be cancelled.
        const waitingToSend = !b.status && !!b.sendAt && b.sendAt > now;
        return (
          <div key={b.id}>
            <button className="off-row" autoFocus={b.id === openId} aria-expanded={open === b.id} onClick={() => setOpen(o => o === b.id ? null : b.id)}>
              <span className="off-row-main">
                <span className="off-row-title" style={{ display: 'block' }}>{b.subject}</span>
                <span className="off-row-sub" style={WHOLE}>
                  {b.byEmail === mine ? 'From you' : <>From <EmailText>{b.byEmail}</EmailText></>} to {sentTo(b, events, nameOf)}&nbsp;· {keepTimes(waitingToSend && b.sendAt ? `Scheduled for ${fmtWhen(b.sendAt, TZ, deviceElsewhere(TZ))}` : when(b.sendAt ?? b.queuedAt))}
                </span>
              </span>
              <span className={`off-pill ${pill.tone}`}>{pill.text}</span>
            </button>
            {open === b.id && (
              <div style={{ padding: '8px 0 12px' }}>
                {b.reason && <p className="off-hint off-warn" role="alert">{b.reason}</p>}
                {waitingToSend && b.sendAt && (
                  <>
                    <p className="off-hint">Goes out {fmtWhen(b.sendAt, TZ, deviceElsewhere(TZ))}. Who it reaches is worked out then, from the roster as it is that day.</p>
                    <button className="dir-tool-btn" style={{ minHeight: 44 }} onClick={() => { void cancelOne(b); }}>Cancel this message</button>
                    {cancelFailed === b.id && <p role="alert" className="off-hint off-warn">That did not cancel. It may already be going out. Check your connection and look again in a minute.</p>}
                  </>
                )}
                {!!b.counts?.hub && b.counts.send > 0 && <p className="off-hint">Sent to the Hub page of {b.counts.hub} player{b.counts.hub === 1 ? '' : 's'}. The lines below are the emails that say so.</p>}
                {rows.length > 0 && <p className="off-hint"><strong>{tally(rows, now)}</strong></p>}
                {[...rows].sort((x, y) => lastFirst(x.name).localeCompare(lastFirst(y.name))).map(r => {
                  const label = rowLabel(r, now);
                  return (
                    <div key={r.personnelId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, padding: '5px 0', fontSize: 14 }}>
                      <span>
                        {lastFirst(r.name)}
                        {r.state === 'failed' && r.error ? <span className="off-hint off-warn" style={{ display: 'block' }}>{r.error}</span> : null}
                        {r.state === 'shared' ? <span className="off-hint" style={{ display: 'block' }}>Shares an email address{r.with ? ` with ${lastFirst(r.with)}` : ''}, so one email went to both.</span> : null}
                        {label === 'Not emailed' ? <span className="off-hint off-warn" style={{ display: 'block' }}>{b.counts?.hub ? 'The email did not go. The message itself is on their page, so there is no need to send it again.' : 'Still waiting after a day, so it did not go. Send it again or email them yourself.'}</span> : null}
                      </span>
                      <span className={`off-pill ${label === 'Not emailed' ? 'failed' : r.state === 'hub' ? 'sent' : r.state}`}>{label}</span>
                    </div>
                  );
                })}
                <details style={{ marginTop: 8 }}><summary className="off-hint">{b.status === 'refused' ? 'What you wrote' : waitingToSend ? 'What will be sent' : 'What was sent'}</summary><p style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{b.body}</p></details>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ── Chat links ────────────────────────────────────────── */

function ChatLinks() {
  const { personnel, loading: rosterLoading } = usePersonnel();
  const { links, save, clear, loading } = useSectionLinks(true);
  const [section, setSection] = useState('');
  const [draft, setDraft] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const sections = useMemo(() => [...new Set(personnel.filter(p => p.status !== 'Inactive' && p.section).map(p => p.section as string))].sort(), [personnel]);
  const key = (s: string) => s.trim().toLowerCase();
  const linked = Object.keys(links).sort();
  // A link saved under a section nobody is in now (renamed, emptied) shows on no one's page; list it so it can go.
  const gone = linked.filter(s => !sections.some(x => key(x) === key(s)));
  const saved = (s: string) => Object.entries(links).find(([k]) => key(k) === key(s))?.[1] ?? '';
  const link = draft.trim();
  const bad = link !== '' && !linkOk(link);
  return (
    <div className="off-card">
      <p className="off-hint" style={{ marginTop: 0 }}>
        <Link2 size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Paste a section’s WhatsApp, WeChat, GroupMe or Signal invite link. Its players, and anyone doubling in it on a concert, get a button on their page that opens the chat. Any signed-in player can see every section’s link.
      </p>
      {loading || rosterLoading ? <p className="dir-loading" role="status">Loading…</p> : (
        <>
          <label className="off-label" htmlFor="off-link-section">Section</label>
          {/* Its own saved link comes into the box. Only a link pasted before any section was chosen stays. */}
          <Pick id="off-link-section" className="dir-select off-field" value={section} onChange={e => { if (section || !link) setDraft(saved(e.target.value)); setSection(e.target.value); }}>
            <option value="">Choose a section…</option>
            {[...sections, ...gone].map(s => <option key={s} value={s}>{s}</option>)}
          </Pick>
          <label className="off-label" htmlFor="off-link">Chat link</label>
          <LineBox id="off-link" ref={box} className="dir-input off-field" placeholder="https://…" value={draft} onChange={e => setDraft(e.target.value)} aria-invalid={bad} />
          {bad && <p className="off-hint off-warn">A link starts with https:// and has no spaces.</p>}
          <button className="dir-btn dir-btn-primary off-send" disabled={!section || !link || bad || link === saved(section)} onClick={() => { void save(section, link); }}>Save</button>
          {linked.length > 0 && <p className="off-label" style={{ marginTop: 18 }}>Sections with a link</p>}
          {linked.map(s => (
            <div key={s} className="off-link-row">
              <strong>{s}{gone.includes(s) && <span className="off-hint" style={{ display: 'block', fontWeight: 400 }}>No player is in this section now.</span>}</strong>
              <span className="off-hint" style={{ margin: 0, overflowWrap: 'anywhere' }}>{links[s]}</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="dir-tool-btn" style={{ minHeight: 44 }} aria-label={`Edit the ${s} link`} onClick={() => { setSection(sections.find(x => key(x) === key(s)) ?? s); setDraft(links[s]); box.current?.focus(); }}>Edit</button>
                <button className="dir-tool-btn" style={{ minHeight: 44 }} aria-label={`Remove the ${s} link`} onClick={() => { if (key(s) === key(section)) { setSection(''); setDraft(''); } void clear(s); }}>Remove</button>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
