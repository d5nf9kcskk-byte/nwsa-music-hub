import { Pick } from '../../shared/Pick';
import { LineBox } from '../../shared/LineBox';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Pencil, Pin, ChevronLeft, Clock, Printer, Archive, Inbox, Link2, X, Image as ImageIcon, Paperclip } from 'lucide-react';
import { useAnnouncements, useMinuteTick, isArchived } from '../hooks/useAnnouncements';
import { queueUrgentRelay, markRelayHandled } from './urgentRelay';
import { useEnsembles } from '../hooks/useEnsembles';
import { ensembleColor, parseDate, musicEnsembles } from '../utils';
import { EnsembleFilter } from '../components/EnsembleFilter';
import { PrintableUpdates } from './PrintableUpdates';
import { AnnouncementPreview } from './AnnouncementPreview';
import type { AnnounceEmailHandle } from './AnnounceEmail';
import { useModalA11y } from '../../shared/useModalA11y';
import {
  MAX_ANNOUNCEMENT_LINKS, MAX_ANNOUNCEMENT_IMAGES, MAX_ANNOUNCEMENT_FILES,
  type Announcement, type AnnouncementLink, type Attachment,
} from '../types';
import { FileUpload } from '../components/FileUpload';
import { RichTextArea } from '../components/RichTextArea';
import { LazyLinkPicker } from '../components/LinkPickerLazy';
import { reportWriteError, whenQueued } from '../writeStatus';
import { CHECK_MS, STALE_ANNOUNCEMENT, checksWithServer, deviceOnline } from '../hooks/announcementSave';
import { shouldProposeWrites } from '../hooks/usePendingActions';
import { useCurrentDirector } from '../currentDirector';
import { announcementPictures, announcementDownloads } from '../../shared/announcementMedia';
import { backdropClose } from '../../shared/backdropClose';
import { askToClose, registerOverlayClose } from '../../shared/overlayBack';
import { ShareButton } from '../../shared/ShareButton';
import { PostMark, PostText } from '../../shared/PostText';
import { publicLink } from '../shareLink';
import { formChanged } from '../schedule/formGuards';
import { listDrafts, getDraft, putDraft, dropDraft, newDraftId, draftPreview, type Draft } from '../drafts';
import { draftAge } from '../assignments/assignmentDraft';
import { DraftsList } from '../components/DraftsList';
import { WhenCard, SendWhen, ExpireWhen } from '../components/WhenFields';
import { ORG } from '../../org';
import { forSections, postSections } from '../../shared/postAudience';
import {
  deviceElsewhere, endOfNextDay, fmtWhen, momentOf, tomorrowMorning, wallClock,
} from '../../shared/whenPick';
import { plainError } from '../../shared/plainError';

declare const __ORG_PERSONNEL__: boolean;

/** "Also email everyone" (#announce-email): personnel orgs only, so a school
 *  build folds this to null and ships none of it. */
const AnnounceEmail = __ORG_PERSONNEL__ ? lazy(() => import('./AnnounceEmail')) : null;
/** Whose phones the alert goes to (#announce-push): the same. */
const AnnounceAlert = __ORG_PERSONNEL__ ? lazy(() => import('./AnnounceAlert')) : null;

/** What the announcement form holds, as a draft keeps it (#drafts). */
interface AnnFields {
  title: string;
  body: string;
  ensembleId: string | null;
  /** The sections the phone alert is for; none = everyone (#announce-push, personnel orgs only). */
  sections?: string[];
  pinned: boolean;
  links: AnnouncementLink[];
  images: Attachment[];
  files: Attachment[];
  priority: 'info' | 'important' | 'urgent';
  /** Post now (off) or Post later, on a date and time in the org's zone. */
  scheduleOn: boolean;
  publishDate: string;
  publishTime: string;
  /** Expire post (#send-later): off, or a date and time in the org's zone. */
  expireOn: boolean;
  downDate: string;
  downTime: string;
}

/** Dates and times typed on the form are the org's wall clock (#send-later). */
const TZ = ORG.timezone;

/** A draft: the fields, and for changes to a posted announcement which post
 *  and the copy (updatedAt) the changes started from. */
interface AnnDraft {
  editId?: string;
  baseUpdatedAt?: number;
  fields: AnnFields;
}

/** The form's fields for a posted announcement, or a blank new one. */
function fieldsOf(a: Announcement | null): AnnFields {
  const up = a?.publishAt ? wallClock(a.publishAt, TZ) : null;
  // A post with the older date-only `expiresOn` reads as that day's end.
  const down = a?.expiresAt ? wallClock(a.expiresAt, TZ) : a?.expiresOn ? { date: a.expiresOn, time: '23:59' } : null;
  return {
    title: a?.title ?? '',
    body: a?.body ?? '',
    ensembleId: a?.ensembleId ?? null,
    pinned: a?.pinned ?? false,
    links: a?.links ?? [],
    images: a?.images ?? [],
    files: a?.files ?? [],
    priority: a?.priority ?? 'info',
    scheduleOn: !!up,
    publishDate: up?.date ?? '',
    publishTime: up?.time ?? '',
    expireOn: !!down,
    downDate: down?.date ?? '',
    downTime: down?.time ?? '',
    ...(__ORG_PERSONNEL__ ? { sections: postSections(a ?? {}) } : {}),
  };
}

/** A draft kept before Expire post existed held a "Hide after" date. */
function upgradeFields(f: AnnFields & { expiresOn?: string }): AnnFields {
  const { expiresOn, ...rest } = f;
  if (typeof rest.expireOn === 'boolean') return rest;
  return { ...rest, expireOn: !!expiresOn, downDate: expiresOn ?? '', downTime: expiresOn ? '23:59' : '' };
}

interface Props {
  onClose: () => void;
  /** Render as a full page (menu tab) instead of a bottom-sheet overlay. */
  asTab?: boolean;
  /** Open this announcement's editor as soon as the list loads (dashboard tap-to-edit). */
  initialId?: string;
  /** Preselect ensemble filter (from ensemble/class hub). */
  initialEnsembleId?: string;
  /** Open the new announcement form at once, one time (personnel builds only: Today's "Post announcement"). */
  create?: boolean;
}

export function AnnouncementManager({ onClose, asTab, initialId, initialEnsembleId }: Props) {
  // Kept whole: AISO reads `loading` from it, and one more name in the braces would change the school's build.
  const store = useAnnouncements();
  const { announcements, addAnnouncement, updateAnnouncement, deleteAnnouncement, archiveAnnouncement, restoreAnnouncement } = store;
  const me = useCurrentDirector();
  const isOwner = me?.role === 'owner';
  const { ensembles } = useEnsembles();
  const ensembleMap = useMemo(() => Object.fromEntries(ensembles.map(e => [e.id, e])), [ensembles]);
  // `create` is only where the screen starts, as startNew() would leave it, so closing the form never opens it again.
  // With a draft waiting it starts on the list, where the draft is: a blank form hid it.
  // eslint-disable-next-line prefer-rest-params -- not in the braces above: an unused name there would stay in the school's bundle
  const [editing, setEditing] = useState<Announcement | 'new' | null>(__ORG_PERSONNEL__ && (arguments[0] as Props).create && !listDrafts('announcement', me?.email).length ? 'new' : null);
  // The draft the open form carries on from, if any (#drafts).
  const [draft, setDraft] = useState<Draft<AnnDraft> | null>(null);
  const [, setDraftsRead] = useState(0); // re-read the Drafts list after a delete
  const owner = me?.email;
  function startNew() { setDraft(null); setEditing('new'); }
  function openDraft(d: Draft<AnnDraft>) {
    // Changes to a post that has since been deleted carry on as a new post.
    setDraft(d);
    setEditing((d.data.editId && announcements.find(a => a.id === d.data.editId)) || 'new');
  }
  /** Edit a post, carrying on from its draft when it has one. */
  function editPost(a: Announcement) {
    const d = getDraft<AnnDraft>('announcement', owner, `edit-${a.id}`);
    if (d) openDraft(d);
    else { setDraft(null); setEditing(a); }
  }
  const [previewing, setPreviewing] = useState<Announcement | null>(null);
  const [printing, setPrinting] = useState(false);
  const [view, setView] = useState<'active' | 'archived'>('active');
  const musicEns = musicEnsembles(ensembles);
  const [filterEns, setFilterEns] = useState(() => {
    if (initialEnsembleId) return initialEnsembleId;
    try { return localStorage.getItem('dir.announcements.ensemble') ?? ''; } catch { return ''; }
  });
  function pickEns(id: string) {
    setFilterEns(id);
    try { localStorage.setItem('dir.announcements.ensemble', id); } catch { /* private mode */ }
  }
  // Per-ensemble filter; school-wide posts (ensembleId null) always show.
  const byView = announcements.filter(a => {
    const archived = isArchived(a);
    if (view === 'archived') {
      if (!archived) return false;
      // Owner sees everyone's archive; other staff see only their own.
      return isOwner || a.createdByEmail === me?.email;
    }
    return !archived;
  });
  const shown = filterEns
    ? byView.filter(a => a.ensembleId === filterEns || a.ensembleId === null)
    : byView;
  const archivedCount = announcements.filter(a =>
    isArchived(a) && (isOwner || a.createdByEmail === me?.email)).length;

  // Deep link from the Today dashboard: jump straight into that announcement
  // (adjust-state-during-render, guarded by the consumed id).
  const [consumedId, setConsumedId] = useState<string | null>(null);
  if (initialId && consumedId !== initialId && announcements.length > 0) {
    setConsumedId(initialId);
    const target = announcements.find(a => a.id === initialId);
    if (target) editPost(target);
  }

  // (The publish-time relay sweep for scheduled urgent posts lives in
  // useUrgentRelaySweep, mounted by the DirectorApp shell — so it runs
  // whenever any director has the Hub open, not just this screen.)
  const now = useMinuteTick(); // drives the "Scheduled · posts …" chips below
  // Read on every render: the list is fresh whenever the form closes.
  const drafts = listDrafts<AnnDraft>('announcement', owner);

  const ensembleName = (id: string | null) =>
    id === null ? (__ORG_PERSONNEL__ ? 'Everyone' : 'All ensembles') : ensembles.find(e => e.id === id)?.name ?? 'Unknown';

  if (editing) {
    // Two people editing one post: the form loaded `editing`; a newer
    // updatedAt on the live copy means someone else saved since, and saving
    // now would silently replace their change.
    const live = editing === 'new' ? undefined : announcements.find(a => a.id === editing.id);
    const editedElsewhere = editing !== 'new' && (live?.updatedAt ?? 0) > (editing.updatedAt ?? 0);
    return (
      <AnnouncementForm
        announcement={editing === 'new' ? null : editing}
        draft={draft}
        owner={owner}
        draftStale={!!draft && editing !== 'new' && (editing.updatedAt ?? 0) > (draft.data.baseUpdatedAt ?? 0)}
        editedElsewhere={editedElsewhere}
        ensembles={musicEns}
        onSave={async data => {
          let id: string | undefined;
          if (editing === 'new') id = await addAnnouncement(data);
          else { await updateAnnouncement(editing.id, data, editing.updatedAt ?? null); id = editing.id; }
          // Urgent announcements enter the notification relay queue (#21).
          // Queue now unless the post is scheduled for later (the sweep in
          // urgentRelay.ts handles those when they go live). Guards:
          //   • wasLiveUrgent — the post already went out as urgent (editing a
          //     typo must not re-notify). A post still WAITING to publish
          //     (publishAt set, relay not yet queued) is NOT live — clearing
          //     its schedule to "post now" must send the relay it never got.
          //   • queueUrgentRelay itself never overwrites an existing entry,
          //     so even a mistaken second call can't re-send the blast.
          const scheduledLater = !!data.publishAt && data.publishAt > Date.now();
          const wasLiveUrgent = editing !== 'new' && editing.priority === 'urgent'
            && !(editing.publishAt && !editing.relayQueuedAt);
          if (id && data.priority === 'urgent' && !scheduledLater && !wasLiveUrgent) {
            try {
              await queueUrgentRelay({
                id, title: data.title, body: data.body, ensembleId: data.ensembleId, links: data.links,
              });
              await markRelayHandled(id);
            } catch { /* relay is best-effort; the announcement itself saved */ }
          }
          if (__ORG_PERSONNEL__) return id;
        }}
        onDelete={editing !== 'new' ? async () => deleteAnnouncement(editing.id) : undefined}
        onArchive={editing !== 'new' && !isArchived(editing) ? async () => archiveAnnouncement(editing.id) : undefined}
        onRestore={editing !== 'new' && isArchived(editing) ? async () => restoreAnnouncement(editing.id) : undefined}
        onBack={() => { setEditing(null); setDraft(null); }}
        onClose={asTab ? () => { setEditing(null); setDraft(null); } : onClose}
        asTab={asTab}
      />
    );
  }

  const inner = (
    <>
        {asTab && (
          <div className="dir-section-header">
            <span className="dir-section-title">Announcements</span>
            {/* New Announcement belongs at the TOP of the tab. It used to sit
                only in the footer, below every post — so writing one meant
                scrolling the whole list to reach the button, which on a phone
                with a long list is most of the page. The drawer keeps its
                footer button, where a sticky footer is the right shape. */}
            <div className="dir-section-header-actions">
              <button className="dir-btn dir-btn-primary dir-btn-sm" onClick={startNew}>
                <Plus size={15} style={{ verticalAlign: '-3px' }} /> New Announcement
              </button>
              <button className="dir-tool-btn" onClick={() => setPrinting(true)}>
                <Printer size={14} /> Print
              </button>
            </div>
          </div>
        )}
        {announcements.length > 0 && (
          <div className="dir-messages-toolbar" style={{ marginBottom: 8, paddingInline: 16 }}>
            <button
              className={`dir-tool-btn${view === 'active' ? ' active' : ''}`}
              onClick={() => setView('active')}
            >
              <Inbox size={15} /> Active
            </button>
            <button
              className={`dir-tool-btn${view === 'archived' ? ' active' : ''}`}
              onClick={() => setView('archived')}
            >
              <Archive size={15} /> Archived{archivedCount > 0 ? ` (${archivedCount})` : ''}
            </button>
          </div>
        )}
        {announcements.length > 0 && (
          <EnsembleFilter ensembles={ensembles} value={filterEns} onChange={pickEns} />
        )}
        {/* A drawer body is a SCROLLER; a tab body must not be. .dir-drawer-body
            carries overflow-y:auto AND overscroll-behavior:contain, so on a full
            tab it becomes a second scroll box that refuses to chain — once the
            list is at its top, scrolling up does nothing and the page cannot be
            scrolled back. .dir-page-body is the same padding and gap with no
            nested scroll, which is what a tab wants. */}
        <div className={asTab ? 'dir-page-body' : 'dir-drawer-body'}>
          {view === 'active' && (
            <DraftsList
              items={drafts.map(d => ({
                id: d.id,
                title: d.data.fields.title.trim() || 'Untitled',
                sub: `Saved ${draftAge(d.savedAt, now)}${d.data.editId ? ' · changes to a posted announcement' : ''}`,
                preview: draftPreview(d.data.fields.body),
              }))}
              onOpen={id => { const d = drafts.find(x => x.id === id); if (d) openDraft(d); }}
              onDelete={id => { dropDraft('announcement', owner, id); setDraftsRead(n => n + 1); }}
            />
          )}
          {__ORG_PERSONNEL__ && store.loading ? <p className="dir-loading" role="status">Loading…</p> : announcements.length === 0 ? (
            <div className="dir-empty-inline">{__ORG_PERSONNEL__ ? 'No announcements yet. Post one to show it to players.' : 'No announcements yet. Post one to show it on the public site.'}</div>
          ) : shown.length === 0 ? (
            <div className="dir-empty-inline">
              {view === 'archived'
                ? 'Nothing archived yet. Archive a post to keep it here instead of deleting it.'
                : 'No announcements for this ensemble.'}
            </div>
          ) : (
            shown.map(a => (
              <div key={a.id} className="dir-ens-row dir-announce-full" onClick={() => setPreviewing(a)}>
                <span className="dir-ens-swatch" style={{ background: a.ensembleId ? ensembleColor(ensembles.find(e => e.id === a.ensembleId)) : '#64748b' }} />
                <div className="dir-ens-info">
                  <div className="dir-ens-name">
                    {__ORG_PERSONNEL__ ? null : a.pinned && <Pin size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />}
                    {__ORG_PERSONNEL__ ? <button type="button" className="dir-open-title">{a.pinned && <Pin size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />}{a.title}</button> : a.title} <PostMark priority={a.priority} />
                  </div>
                  <div className="dir-ens-sub">
                    {a.publishAt && a.publishAt > now && (
                      <span className="dir-ann-scheduled">
                        <Clock size={11} style={{ verticalAlign: '-1.5px' }} /> Scheduled · posts {fmtWhen(a.publishAt, TZ)}
                        {__ORG_PERSONNEL__ ? '\u00a0· ' : ' · '}
                      </span>
                    )}
                    {isOwner && a.createdBy && (
                      <span>{a.createdBy}{a.createdByEmail === me?.email ? ' (you)' : ''}{__ORG_PERSONNEL__ ? '\u00a0· ' : ' · '}</span>
                    )}
                    {__ORG_PERSONNEL__ ? [forSections(a), (a.ensembleId || !forSections(a)) && ensembleName(a.ensembleId)].filter(Boolean).join('\u00a0· ') : ensembleName(a.ensembleId)}
                    {a.expiresAt ? `${__ORG_PERSONNEL__ ? '\u00a0' : ' '}· ${a.expiresAt > now ? 'expires' : 'expired'} ${fmtWhen(a.expiresAt, TZ)}`
                      : a.expiresOn ? `${__ORG_PERSONNEL__ ? '\u00a0' : ' '}· through ${parseDate(a.expiresOn).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}
                    {isArchived(a) && a.archivedAt ? `${__ORG_PERSONNEL__ ? '\u00a0' : ' '}· archived ${new Date(a.archivedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}
                  </div>
                  <PostText text={a.body} className="dir-announce-body" />
                  {/* The list is where a director checks their own post. A
                      picture that shows only on the public site is a picture
                      they cannot proof-read from here. */}
                  {announcementPictures(a).length > 0 && (
                    <div className="dir-ann-thumbs">
                      {announcementPictures(a).map((img, i) => (
                        <img key={`${img.url}-${i}`} src={img.url} alt={img.name} className="dir-ann-thumb" loading="lazy" />
                      ))}
                    </div>
                  )}
                  {announcementDownloads(a).length > 0 && (
                    <div className="dir-ens-sub">
                      {announcementDownloads(a).map(f => f.name).join(__ORG_PERSONNEL__ ? '\u00a0· ' : ' · ')}
                    </div>
                  )}
                </div>
                <button className="dir-icon-btn" onClick={e => { e.stopPropagation(); editPost(a); }} aria-label="Edit">
                  <Pencil size={16} />
                </button>
              </div>
            ))
          )}
        </div>
        {/* Drawer only: on the tab the button lives in the header above, and
            two identical buttons on one screen is a question, not a shortcut. */}
        {!asTab && (
          <div className="dir-drawer-footer">
            <button className="dir-btn dir-btn-primary" onClick={startNew}>
              <Plus size={16} style={{ verticalAlign: '-3px' }} /> New Announcement
            </button>
          </div>
        )}
    </>
  );

  if (asTab) {
    return (
      <>
        <div className="dir-tab-page">{inner}</div>
        {printing && <PrintableUpdates onClose={() => setPrinting(false)} />}
        {previewing && <AnnouncementPreview announcement={previewing} ensembleMap={ensembleMap} onClose={() => setPreviewing(null)} />}
      </>
    );
  }

  return (
    <>
      <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
        <div className="dir-drawer">
          <div className="dir-drawer-handle" />
          <div className="dir-drawer-header">
            <span className="dir-drawer-title">Announcements</span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button className="dir-icon-btn" onClick={() => setPrinting(true)} aria-label="Print updates" title="Print updates">
                <Printer size={16} />
              </button>
              <button className="dir-drawer-close" onClick={onClose}>×</button>
            </div>
          </div>
          {inner}
        </div>
      </div>
      {printing && <PrintableUpdates onClose={() => setPrinting(false)} />}
      {previewing && <AnnouncementPreview announcement={previewing} ensembleMap={ensembleMap} onClose={() => setPreviewing(null)} />}
    </>
  );
}


interface FormProps {
  announcement: Announcement | null;
  /** Carry on from this draft (#drafts). */
  draft?: Draft<AnnDraft> | null;
  /** The signed-in address the drafts are kept under. */
  owner?: string;
  /** The post was saved after these drafted changes began. */
  draftStale?: boolean;
  ensembles: { id: string; name: string }[];
  /** Resolves with the post's id on a personnel build, for its email (#announce-email). */
  onSave: (data: Omit<Announcement, 'id'>) => Promise<string | void>;
  /** Someone else saved this post after this form opened. */
  editedElsewhere?: boolean;
  onDelete?: () => Promise<void>;
  onArchive?: () => Promise<void>;
  onRestore?: () => Promise<void>;
  onBack: () => void;
  onClose: () => void;
  asTab?: boolean;
}

function AnnouncementForm({ announcement, draft, owner, draftStale, ensembles, onSave, editedElsewhere, onDelete, onArchive, onRestore, onBack, onClose, asTab }: FormProps) {
  // Drawer mode only — asTab renders as ordinary page content, not an
  // overlay, so there's no back-gesture-closes-overlay behavior to wire up.
  // (Set up below, once `leave` exists.)
  // The post as saved, and where the form starts: the draft when carrying on.
  const [base] = useState(() => fieldsOf(announcement));
  const start = draft ? upgradeFields(draft.data.fields) : base;
  const [title, setTitle] = useState(start.title);
  const [body, setBody] = useState(start.body);
  const [ensembleId, setEnsembleId] = useState<string | null>(start.ensembleId);
  const [pinned, setPinned] = useState(start.pinned);
  const [links, setLinks] = useState<AnnouncementLink[]>(start.links);
  const [images, setImages] = useState<Attachment[]>(start.images);
  const [files, setFiles] = useState<Attachment[]>(start.files);
  const [pickingLink, setPickingLink] = useState(false);
  const [priority, setPriority] = useState<'info' | 'important' | 'urgent'>(start.priority);
  // Send later: a date + time pair the post stays hidden until. Off means "post now".
  const [publishDate, setPublishDate] = useState(start.publishDate);
  const [publishTime, setPublishTime] = useState(start.publishTime);
  const [scheduleOn, setScheduleOn] = useState(start.scheduleOn);
  // Expire post: off, or a date and time ("Up for" fills them in).
  const [expireOn, setExpireOn] = useState(start.expireOn);
  const [downDate, setDownDate] = useState(start.downDate);
  const [downTime, setDownTime] = useState(start.downTime);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  // "Also email everyone" (#announce-email): personnel orgs only. The
  // condition is a build-time literal, so the hook order is fixed for any one
  // build, and a school build folds both lines away.
  /* eslint-disable react-hooks/rules-of-hooks */
  const emailStep = __ORG_PERSONNEL__ ? useRef<AnnounceEmailHandle>(null) : undefined;
  // Whose phones the alert goes to (#announce-push), the same way.
  const alertTo = __ORG_PERSONNEL__ ? useState<string[]>(start.sections ?? []) : undefined;
  /* eslint-enable react-hooks/rules-of-hooks */

  /** Later prefills tomorrow at 8:00 AM so the boxes are never blank; Now
   *  clears the schedule. */
  function setLater(later: boolean) {
    setScheduleOn(later);
    if (!later) { setPublishDate(''); setPublishTime(''); return; }
    if (!publishDate) {
      const t = tomorrowMorning(Date.now(), TZ);
      setPublishDate(t.date);
      setPublishTime(t.time);
    }
  }

  /** The schedule inputs as epoch ms, org time; undefined for Now. (The urgent
   *  Teams/email relay is queued by the manager: immediately for live posts,
   *  at publish time for scheduled ones.) */
  function publishAtValue(): number | undefined {
    return scheduleOn ? momentOf(publishDate, publishTime || '00:00', TZ) : undefined;
  }
  const scheduledPreview = publishAtValue();
  const nowTick = useMinuteTick();
  const isScheduling = !!scheduledPreview && scheduledPreview > nowTick;
  // When it goes up and expires, for the card's sentence and the save.
  const upAt = isScheduling && scheduledPreview ? scheduledPreview : nowTick;
  const downAt = expireOn ? momentOf(downDate, downTime, TZ) : undefined;
  const downChanged = expireOn !== base.expireOn || downDate !== base.downDate || downTime !== base.downTime;
  /** Ticking "Expire post" starts on the end of the day after it goes up. */
  function tickExpire(on: boolean) {
    setExpireOn(on);
    if (on && !downDate) {
      const d = endOfNextDay(upAt, TZ);
      setDownDate(d.date);
      setDownTime(d.time);
    }
  }
  const zone = deviceElsewhere(TZ);
  // A post already showing is up: its words say so, not "when you post it".
  const isUp = !!announcement && !(announcement.publishAt && announcement.publishAt > nowTick);
  const upWords = scheduleOn && scheduledPreview === undefined ? 'Pick a date and time to post it.'
    : isScheduling && scheduledPreview ? `Goes up ${fmtWhen(scheduledPreview, TZ, zone)}.`
    : isUp ? 'Up now.'
    : scheduleOn ? 'That time has passed, so it goes up when you post it.'
    : 'Goes up when you post it.';
  /** "Up for 1 day": the expire date and time that many days after it goes up. */
  function upFor(ms: number) {
    const d = wallClock(upAt + ms, TZ);
    setDownDate(d.date);
    setDownTime(d.time);
  }
  const downWords = !expireOn ? 'Stays up until you archive or delete it.'
    : downAt === undefined ? 'Pick a date and time for it to expire.'
    : downAt <= upAt ? (downChanged ? 'That is before it goes up. Pick a later time.' : 'Already expired.')
    : `Expires ${fmtWhen(downAt, TZ, zone)}.`;
  const relayWords = !__ORG_PERSONNEL__ && isScheduling && priority === 'urgent'
    ? ' The urgent alert goes out then, the next time a director has the Hub open.' : '';

  // Every change is kept as a draft on this device as it is typed (#drafts):
  // a reload, a closed window or a stray Back loses nothing, and the Drafts
  // list on the Announcements screen carries on from it. A form put back to
  // the post as saved keeps no draft. One draft per posted announcement
  // (`edit-<id>`), a new id for each new one.
  const draftFields: AnnFields = { title, body, ensembleId, pinned, links, images, files, priority, scheduleOn, publishDate, publishTime, expireOn, downDate, downTime, ...(__ORG_PERSONNEL__ ? { sections: alertTo![0] } : {}) };
  const dirty = formChanged(draftFields, base);
  const [draftId] = useState(() => draft?.id ?? (announcement ? `edit-${announcement.id}` : newDraftId()));
  const editId = announcement?.id;
  const baseUpdatedAt = draft?.data.baseUpdatedAt ?? announcement?.updatedAt;
  // "Also email everyone" is never in the draft: it starts unticked every time (#email-opt-in).
  const draftJson = JSON.stringify(draftFields);
  useEffect(() => {
    if (dirty) putDraft<AnnDraft>('announcement', owner, draftId, { editId, baseUpdatedAt, fields: JSON.parse(draftJson) as AnnFields });
    else dropDraft('announcement', owner, draftId);
  }, [dirty, draftJson, owner, draftId, editId, baseUpdatedAt]);

  // Escape, Back, ×, a tap outside and the footer's Back go through `leave`.
  // With the draft kept there is nothing to ask; without a signed-in address
  // to keep it under, every way out still asks first.
  const fields = { title, body, ensembleId, pinned, links, images, files, priority, publishAt: scheduledPreview, expireOn, downDate, downTime, ...(__ORG_PERSONNEL__ ? { sections: alertTo![0] } : {}) };
  const [opened] = useState(fields);
  const leave = (go: () => void) => (owner ? go() : askToClose(formChanged(fields, opened), go));
  const panelRef = useModalA11y<HTMLDivElement>(() => leave(onBack), !asTab, { closeOnBack: true });
  if (__ORG_PERSONNEL__) {
    /* eslint-disable react-hooks/rules-of-hooks -- a build-time constant: the same branch every render */
    // As a page it has no dialog hook, so Back left the whole screen. It goes back to the list, as its own Back does.
    const way = useRef(() => {});
    useEffect(() => { way.current = () => leave(onBack); });
    useEffect(() => (asTab ? registerOverlayClose(() => way.current()) : undefined), [asTab]);
    /* eslint-enable react-hooks/rules-of-hooks */
  }

  async function handleSave() {
    if (!title.trim()) return;
    if (editedElsewhere) {
      setSaveError(STALE_ANNOUNCEMENT);
      return;
    }
    if (scheduleOn && scheduledPreview === undefined) {
      setSaveError('Pick a date and time to post it, or tick Post now.');
      return;
    }
    // The expire time must come after the moment it goes up: now, or the
    // post-later time.
    const postedAt = Date.now();
    const goesUp = scheduledPreview && scheduledPreview > postedAt ? scheduledPreview : postedAt;
    const comesDown = expireOn ? momentOf(downDate, downTime, TZ) : undefined;
    if (downChanged && expireOn && comesDown === undefined) {
      setSaveError('Pick a date and time for it to expire, or untick Expire post.');
      return;
    }
    // A post that expires before it goes up would never show anywhere:
    // catch the crossed times instead of saving a ghost.
    if (downChanged && comesDown !== undefined && comesDown <= goesUp) {
      setSaveError('It would expire before it goes up. Pick a later expire time.');
      return;
    }
    // The email's checks come before anything is written: a tax number, or a
    // No to "Email N players?", stops the Post too (#announce-email).
    const mail = __ORG_PERSONNEL__ ? emailStep!.current?.prepare(title.trim(), body.trim()) : null;
    if (__ORG_PERSONNEL__ && mail === false) return;
    setSaving(true);
    setSaveError('');
    try {
      const save = onSave({
        title: title.trim(),
        body: body.trim() || undefined,
        ensembleId,
        priority: priority === 'info' ? undefined : priority,
        pinned: pinned || undefined,
        // Undefined, not [] — Firestore stores an empty array as a real field,
        // and every other optional here follows the same rule.
        links: links.length ? links.slice(0, MAX_ANNOUNCEMENT_LINKS) : undefined,
        images: images.length ? images.slice(0, MAX_ANNOUNCEMENT_IMAGES) : undefined,
        files: files.length ? files.slice(0, MAX_ANNOUNCEMENT_FILES) : undefined,
        // Untouched, an older post keeps the expiry it has (an older
        // `expiresOn` stays as written). Set here, the exact moment replaces it.
        ...(downChanged ? { expiresAt: comesDown, expiresOn: undefined } : {}),
        publishAt: scheduledPreview,
        createdAt: announcement?.createdAt ?? Date.now(),
        ...(__ORG_PERSONNEL__ ? { sections: alertTo![0].length ? alertTo![0] : undefined } : {}),
      });
      // Only a post that saved is emailed, once it has its id.
      if (__ORG_PERSONNEL__ && mail) void save.then(id => { if (id) mail(id); }, () => {});
      // An edit checked against the server waits for its answer (the check
      // gives up after CHECK_MS) and is never reported as queued, so the form
      // stays open on a refusal. A new post, a request for approval and an
      // offline edit may queue. A save still out when the form closes (a slow
      // line) can be refused later: it goes to the save tray, not nowhere.
      const checked = !!announcement && !shouldProposeWrites()
        && checksWithServer(announcement.updatedAt ?? null, deviceOnline());
      if (await whenQueued(save, checked ? CHECK_MS + 2500 : undefined) === 'queued') {
        void save.catch(e => reportWriteError(plainError(e, 'An announcement did not save.')));
      }
      dropDraft('announcement', owner, draftId);
      onBack();
    } catch (e) {
      setSaving(false);
      setSaveError(plainError(e, 'Could not post. Try again.'));
    }
  }

  async function handleDelete() {
    if (!onDelete) return;
    setSaving(true);
    setSaveError('');
    try {
      await onDelete();
      // A scheduled post's email still waiting goes with it (#announce-email).
      if (__ORG_PERSONNEL__) emailStep!.current?.drop();
      dropDraft('announcement', owner, draftId);
      onClose();
    } catch (e) {
      setSaving(false);
      setSaveError(plainError(e, 'Could not delete. Try again.'));
    }
  }

  async function handleArchive() {
    if (!onArchive) return;
    setSaving(true);
    setSaveError('');
    try {
      await onArchive();
      if (__ORG_PERSONNEL__) emailStep!.current?.drop();
      onBack();
    } catch (e) {
      setSaving(false);
      setSaveError(plainError(e, 'Could not archive. Try again.'));
    }
  }

  async function handleRestore() {
    if (!onRestore) return;
    setSaving(true);
    setSaveError('');
    try {
      await onRestore();
      onBack();
    } catch (e) {
      setSaving(false);
      setSaveError(plainError(e, 'Could not restore. Try again.'));
    }
  }

  const formInner = (
    <>
        {pickingLink && (
          <LazyLinkPicker
            onClose={() => setPickingLink(false)}
            onPick={(label, url) => {
              setPickingLink(false);
              // Same address twice adds nothing but clutter.
              setLinks(ls => (ls.some(l => l.url === url) ? ls : [...ls, { label, url }]));
            }}
          />
        )}
        {/* Same nested-scroller trap the list above avoids: on a full tab
            .dir-drawer-body's overflow-y:auto + overscroll-behavior:contain
            make a second scroll box that refuses to chain, so once the form
            hits either end the page itself stops scrolling. */}
        <div className={asTab ? 'dir-page-body' : 'dir-drawer-body'}>
          {draftStale && (
            <div className="dir-field-hint" role="note" style={{ color: 'var(--dir-danger)' }}>
              This post was changed after you started these edits. Posting replaces those changes with yours.
            </div>
          )}
          <div className="dir-field">
            <label className="dir-label">Title *</label>
            <LineBox className="dir-input" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Bring your folder Friday" />
          </div>

          <div className="dir-field">
            <label className="dir-label">Message</label>
            <RichTextArea value={body} onChange={setBody} rows={4} placeholder="Optional details…" />
          </div>

          <div className="dir-field">
            <label className="dir-label">Related links</label>
            {links.length > 0 && (
              <div className="dir-ann-linkrow">
                {links.map((l, i) => (
                  <span key={`${l.url}-${i}`} className="dir-ann-linkchip">
                    <Link2 size={12} />
                    <span className="dir-ann-linkchip-label">{l.label}</span>
                    <button
                      type="button"
                      onClick={() => setLinks(ls => ls.filter((_, j) => j !== i))}
                      aria-label={`Remove ${l.label}`}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <button
              type="button"
              className={__ORG_PERSONNEL__ ? 'dir-tool-btn' : 'dir-btn dir-btn-ghost'}
              style={{ marginTop: links.length ? 8 : 0 }}
              disabled={links.length >= MAX_ANNOUNCEMENT_LINKS}
              onClick={() => setPickingLink(true)}
            >
              <Link2 size={13} /> Add a link
            </button>
            <div className="dir-field-hint">
              {links.length >= MAX_ANNOUNCEMENT_LINKS
                ? `That is the limit of ${MAX_ANNOUNCEMENT_LINKS} — remove one to add another.`
                : 'Shown as buttons under the message. Use these for “here is the thing I am talking about”; links inside the message itself go in with the toolbar’s link button.'}
            </div>
          </div>

          <div className="dir-field">
            <label className="dir-label"><ImageIcon size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />Pictures</label>
            <FileUpload
              attachments={images}
              onChange={next => setImages(next.slice(0, MAX_ANNOUNCEMENT_IMAGES))}
              folder={`announcements/${announcement?.id ?? 'new'}`}
              accept="image/*"
              label="Add a picture"
            />
            <div className="dir-field-hint">
              {images.length >= MAX_ANNOUNCEMENT_IMAGES
                ? `That is the limit of ${MAX_ANNOUNCEMENT_IMAGES} — remove one to add another.`
                : 'Shown full width inside the post, tap to open the original. Good for a flyer or a screenshot of a times list. ' + (__ORG_PERSONNEL__ ? 'Players' : 'Families') + ' can read it without downloading anything.'}
            </div>
          </div>

          <div className="dir-field">
            <label className="dir-label"><Paperclip size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />Attachments</label>
            <FileUpload
              attachments={files}
              onChange={next => setFiles(next.slice(0, MAX_ANNOUNCEMENT_FILES))}
              folder={`announcements/${announcement?.id ?? 'new'}`}
              label="Attach a file"
            />
            <div className="dir-field-hint">
              {files.length >= MAX_ANNOUNCEMENT_FILES
                ? `That is the limit of ${MAX_ANNOUNCEMENT_FILES} — remove one to add another.`
                : __ORG_PERSONNEL__
                  ? 'A PDF or form to download. Every player can open anything you attach, the same as the post itself.'
                  : 'A PDF or form to download. Anything you attach is public, the same as the post itself.'}
            </div>
          </div>

          <div className="dir-field">
            <label className="dir-label">Show to</label>
            <Pick className="dir-input" value={ensembleId ?? ''} onChange={e => setEnsembleId(e.target.value || null)}>
              <option value="">{__ORG_PERSONNEL__ ? 'Everyone' : 'All ensembles (school-wide)'}</option>
              {ensembles.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </Pick>
          </div>

          <div className="dir-field">
            <label className="dir-label">Urgency</label>
            <div className="dir-segment">
              <button type="button" className={`dir-segment-btn ${priority === 'info' ? 'active' : ''}`} onClick={() => setPriority('info')}>Info</button>
              <button type="button" className={`dir-segment-btn ${priority === 'important' ? 'active' : ''}`} onClick={() => setPriority('important')}>Important</button>
              <button type="button" className={`dir-segment-btn ${priority === 'urgent' ? 'active' : ''}`} onClick={() => setPriority('urgent')}>🚨 Urgent</button>
            </div>
            <div className="dir-field-hint">{__ORG_PERSONNEL__ ? 'Urgent shows as a red banner on every page players open. Important gets a gold edge.' : 'Urgent shows as a red banner on every public page. Important gets a gold edge.'}</div>
          </div>

          {/* On AISO a tick like every other yes or no here, in the When box's own look. */}
          {__ORG_PERSONNEL__ ? (
            <div className="dir-field dir-schedule dir-when">
              <label className="tick-row">
                <input type="checkbox" className="tick" checked={pinned} onChange={e => setPinned(e.target.checked)} /> Pin to top
              </label>
            </div>
          ) : (
            <div className="dir-field">
              <label className="dir-label">Pinned</label>
              <button
                type="button"
                className={`dir-toggle ${pinned ? 'on' : ''}`}
                onClick={() => setPinned(p => !p)}
              >
                <Pin size={14} /> {pinned ? 'Pinned' : 'Pin to top'}
              </button>
            </div>
          )}

          <WhenCard summary={`${upWords} ${downWords}${relayWords}`}>
            <SendWhen
              verb="Post" later={scheduleOn} date={publishDate} time={publishTime}
              onLater={setLater} onDate={setPublishDate} onTime={setPublishTime}
            />
            <ExpireWhen
              on={expireOn} date={downDate} time={downTime}
              onOn={tickExpire} onDate={setDownDate} onTime={setDownTime} onUpFor={upFor}
            />
            {/* Whose phones the alert goes to (#announce-push), then "Also email everyone" (#announce-email): the
                block's third and fourth rows, personnel builds only. */}
            {__ORG_PERSONNEL__ && AnnounceEmail && AnnounceAlert ? (
              <Suspense fallback={null}>
                <AnnounceAlert sections={alertTo![0]} onChange={alertTo![1]} isUp={isUp}
                  group={ensembles.find(e => e.id === ensembleId)?.name} />
                <AnnounceEmail handle={emailStep!} everyone={ensembleId === null}
                  at={isScheduling ? scheduledPreview : undefined} postId={announcement?.id} postAt={announcement?.publishAt} />
              </Suspense>
            ) : null}
          </WhenCard>

          {announcement && onRestore && (
            <button className="dir-btn dir-btn-ghost" onClick={handleRestore} disabled={saving}>
              <Inbox size={14} style={{ verticalAlign: '-2px' }} /> Restore to active
            </button>
          )}

          {announcement && onArchive && (
            <button className="dir-btn dir-btn-ghost" onClick={handleArchive} disabled={saving}>
              <Archive size={14} style={{ verticalAlign: '-2px' }} /> Archive
            </button>
          )}

          {announcement && onDelete && (
            confirmDelete ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="dir-btn dir-btn-danger" style={{ flex: 1 }} onClick={handleDelete} disabled={saving}>Confirm Delete</button>
                <button className="dir-btn dir-btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
              </div>
            ) : (
              <button className="dir-btn dir-btn-danger" onClick={() => setConfirmDelete(true)}>Delete permanently</button>
            )
          )}
        </div>
        {saveError && (
          <div style={{ padding: '4px 16px 0', fontSize: 13, color: 'var(--dir-danger)' }}>{saveError}</div>
        )}
        {owner && dirty && (
          <div className="dir-field-hint" aria-live="polite" style={{ padding: '4px 16px 0' }}>
            Draft saved on this device. If you leave, it waits under Drafts.
          </div>
        )}
        <div className="dir-drawer-footer">
          <button className="dir-btn dir-btn-ghost" onClick={() => leave(onBack)}>Back</button>
          <button className="dir-btn dir-btn-primary" onClick={handleSave} disabled={saving || !title.trim()}>
            {saving ? 'Saving…' : isScheduling ? 'Schedule' : 'Post'}
          </button>
        </div>
    </>
  );

  if (asTab) {
    return (
      <div className="dir-tab-page">
        <div className="dir-sc-panel-head">
          <button className="dir-drawer-back" onClick={() => leave(onBack)}><ChevronLeft size={18} /> Back</button>
          <div className="dir-sc-student">
            <div className="dir-sc-student-name">{announcement ? 'Edit Announcement' : 'New Announcement'}</div>
          </div>
        </div>
        {formInner}
      </div>
    );
  }

  return (
    <div className="dir-drawer-overlay" {...backdropClose(() => leave(onClose))}>
      <div className="dir-drawer" role="dialog" aria-modal="true" aria-label={announcement ? 'Edit Announcement' : 'New Announcement'} tabIndex={-1} ref={panelRef}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <button className="dir-drawer-back" onClick={() => leave(onBack)}><ChevronLeft size={18} /> Back</button>
          <span className="dir-drawer-title">{announcement ? 'Edit Announcement' : 'New Announcement'}</span>
          {announcement && <ShareButton className="dir-link-btn" url={publicLink(`/announcements#ann-${announcement.id}`)} title={announcement.title} />}
          <button className="dir-drawer-close" onClick={() => leave(onClose)}>×</button>
        </div>
        {formInner}
      </div>
    </div>
  );
}
