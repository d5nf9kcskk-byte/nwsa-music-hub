/**
 * History (#history, personnel orgs only): who did what, when, to which
 * record, and what it said before. Pure: what is kept, what never is, and the
 * words. Its one import has none, so the app, the functions and the scripts load it bare.
 *
 *   functions/src/history.ts        writes the rows, on every Firestore change
 *   src/director/historyStamp.ts    the browser's side: whose change it was
 *   src/director/history/           the Owner's screen
 *
 * A collection is recorded unless it is in IGNORED, with a reason. One this
 * file has never heard of is recorded too, by field names with no values,
 * until somebody lists it here (history.selfcheck.ts fails until they do).
 */
import { displayName } from './personName.ts';

export const HISTORY = 'history';
/** The signed note that rides in the same save as a change and says whose it was. */
export const WHO = 'historyWho';
export const KEEP_DAYS = 400;
/** A note is read within seconds. After this long it is checked and cleared. */
export const WHO_MS = 15 * 60 * 1000;

export const KINDS = {
  roll: 'Roll', contracts: 'Contracts', pay: 'Pay', roster: 'Roster and contacts', concert: 'Chairs and parts',
  sheet: 'Google Sheet', calendar: 'Calendar', news: 'Announcements', messages: 'Messages', requests: 'Requests',
  music: 'Music', forms: 'Forms', access: 'Admins and sign-ins', opened: 'Screens opened', out: 'Printed, saved and shared', other: 'Everything else',
} as const;
export type HistoryKind = keyof typeof KINDS;
/** hub: the Hub by itself. sheet: the Google Sheet. cleanup: the after-concert cleanup. unknown: no name came with it. */
export type HistoryBy = 'person' | 'hub' | 'sheet' | 'cleanup' | 'unknown';
export interface HistoryChange { f: string; was: string; now: string; hushed?: true }
export interface HistoryRow {
  by: HistoryBy; email?: string; name?: string; role?: string;
  /** An unnamed change: who the record itself says, not proven. */
  claim?: string;
  kind: HistoryKind;
  /** did: something that changed no record (a screen opened, a print). missed: a save whose details never arrived. */
  act: 'create' | 'update' | 'delete' | 'did' | 'missed';
  /** The collection, sub-collections joined: 'threads/messages'. */
  col: string;
  doc: string;
  near?: string;
  about?: string;
  players?: { id: string; name: string }[];
  changes?: HistoryChange[];
  /** More changed than is kept in one row. */
  more?: number;
  /** act 'did': the slug and its words. */
  did?: string; detail?: string;
  /** Saved without a signal: the moment of the tap, when it reached the Hub much later. */
  tappedAt?: number;
}

type Data = Record<string, unknown>;
/** The name of the record at a path, when it is known. */
export type NameOf = (path: string) => string | undefined;

interface Col {
  kind: HistoryKind;
  noun: string;
  label?: (d: Data, n: NameOf) => string | undefined;
  /** Stamps the Hub makes by itself: a change to these alone is not history. */
  quiet?: string[];
  /** Said to have changed; the value is never kept. */
  hush?: string[];
  /** If set, every other field is hushed. */
  only?: string[];
  /** The player it is about: a field, or the record's own id. */
  player?: string;
  /** The record it belongs to, whose own history shows it too: a call has its roll, a contract its payments. */
  near?: (d: Data, id: string) => string;
}
const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const ref = (col: string, id: unknown, n: NameOf) => { const i = s(id); return i && (n(`${col}/${i}`) ?? undefined); };
const both = (...a: (string | undefined)[]) => a.filter(Boolean).join(', ') || undefined;

export const RECORDED: Record<string, Col> = {
  serviceAttendance: { kind: 'roll', noun: 'roll mark', player: 'personnelId', near: d => `events/${d.eventId}`, label: (d, n) => ref('events', d.eventId, n) },
  contracts: { kind: 'contracts', noun: 'contract', player: 'personnelId', label: d => s(d.personnelName), quiet: ['mailQuietAt'] },
  contractTemplates: { kind: 'contracts', noun: 'contract wording', label: d => s(d.name) },
  payments: { kind: 'pay', noun: 'payment', player: 'personnelId', near: d => `contracts/${d.contractId}`, label: (d, n) => ref('personnel', d.personnelId, n) },
  personnel: { kind: 'roster', noun: 'roster entry', player: '', label: d => s(d.name) },
  // The cleanup promises these are gone (PlayerPrivacy.tsx), so their values are never copied here.
  personnelContacts: { kind: 'roster', noun: 'contact details', player: '', only: ['email', 'phone', 'emailFromSheet'] },
  concertPersonnel: { kind: 'concert', noun: 'concert setup', near: (_, id) => `events/${id}` },
  sheetLinks: { kind: 'sheet', noun: 'Google Sheet link', label: (d, n) => both(s(d.kind), ref('events', d.concertId, n), s(d.season)), quiet: ['sync'] },
  // A section's group chat: the link lets anyone in.
  sectionLinks: { kind: 'concert', noun: 'section chat link', label: d => s(d.section), hush: ['url'] },
  events: { kind: 'calendar', noun: 'event', label: d => eventLabel(d), quiet: ['equipment.tally'] },
  locations: { kind: 'calendar', noun: 'place', label: d => s(d.name) },
  calendarViews: { kind: 'calendar', noun: 'calendar view', label: d => s(d.name) },
  seatingCharts: { kind: 'concert', noun: 'seating chart', label: d => s(d.name) ?? s(d.title) },
  ensembles: { kind: 'other', noun: 'orchestra', label: d => s(d.name) },
  // One line a Send, not its pen strokes: only each writer's own log of what they sent (isRecorded below).
  'partLayers/pages': { kind: 'music', noun: 'marks sent to everyone with a part', only: [], quiet: ['name'] },
  recordingShares: { kind: 'music', noun: 'shared recording', only: ['share'], quiet: ['at', 'owner'], label: (d, n) => ref('repertoire', s(d.piece)?.replace(/^part\//, ''), n) },
  repertoire: { kind: 'music', noun: 'piece', label: d => s(d.title) },
  documents: { kind: 'other', noun: 'document', label: d => s(d.title) ?? s(d.name) },
  announcements: { kind: 'news', noun: 'announcement', label: d => s(d.title), quiet: ['relayQueuedAt'] },
  readAloudItems: { kind: 'news', noun: 'read-aloud item', label: d => s(d.title) },
  staffNotices: { kind: 'news', noun: 'office notice', label: d => s(d.title), quiet: ['readBy'] },
  // Words of a message are never kept: who wrote, to whom, and when.
  'threads/messages': { kind: 'messages', noun: 'message', player: '^', only: [] },
  memberMailQueue: {
    kind: 'messages', noun: 'message', player: 'personnelId', only: ['audience', 'section', 'personnelId', 'eventId', 'sendAt', 'email'],
    quiet: ['status', 'counts', 'reason', 'claimedAt', 'doneAt', 'processedAt', 'expireAt'],
    label: (d, n) => d.audience === 'section' ? `the ${s(d.section) ?? ''} section` : d.audience === 'person' ? ref('personnel', d.personnelId, n)
      : d.audience === 'call' ? `everyone called to ${ref('events', d.eventId, n) ?? 'an event'}` : 'every player',
  },
  parentMessages: { kind: 'messages', noun: 'message from the website form', only: ['status', 'handledAt', 'handledBy', 'archivedAt'] },
  // A request can say why somebody is ill: what it was and how it was answered, never its words.
  memberRequests: { kind: 'requests', noun: 'request', player: 'personnelId', only: ['kind', 'eventId', 'pieceId', 'status', 'decidedBy', 'decidedAt'], label: d => s(d.personnelName) },
  plannedAbsences: { kind: 'requests', noun: 'absence report', only: ['status', 'decidedBy', 'eventId', 'eventIds'] },
  copyRequests: { kind: 'requests', noun: 'copy request', only: ['status', 'pieceId'] },
  signupForms: { kind: 'forms', noun: 'form', label: d => s(d.title) },
  signupAudiences: { kind: 'forms', noun: 'form audience' },
  signupOwners: { kind: 'forms', noun: 'form owner' },
  signupResponses: { kind: 'forms', noun: 'answer to a form', only: ['formId'] },
  signupSlotBookings: { kind: 'forms', noun: 'booked time', only: ['formId', 'slotId', 'date', 'startTime'] },
  directors: { kind: 'access', noun: 'sign-in entry', player: 'personnelId', label: d => s(d.name), only: ['name', 'role', 'roles', 'personnelId', 'addedBy', 'passwordSet', 'extraEventIds', 'assignedEnsembleIds'] },
  // A link to choose a password was made. Its doc id is the link's own hash.
  passwordSetup: { kind: 'access', noun: 'password link', only: ['email', 'invite'], label: d => s(d.email), quiet: ['usedAt', 'retiredAt', 'sentAt', 'attempts'] },
  pushSubscriptions: { kind: 'access', noun: 'phone alerts on a device', player: 'personnelId', only: ['personnelId', 'staffEmail'], quiet: ['updatedAt', 'lastSeenAt', 'token', 'agent', 'lang', 'scope'] },
  settings: { kind: 'other', noun: 'setting' },
  pushSettings: { kind: 'other', noun: 'setting' },
  pendingActions: { kind: 'other', noun: 'change waiting for an OK', only: ['type', 'status', 'decidedBy'] },
  loginEvents: { kind: 'access', noun: 'sign-in' },
  activityLog: { kind: 'opened', noun: 'action' },
};

/** Not history, and why. A change here leaves no row. */
export const IGNORED: Record<string, string> = {
  [HISTORY]: 'the history itself',
  [WHO]: 'the note that says whose change it was',
  paymentLog: 'written with every payment, which is recorded itself',
  threads: 'read stamps and the newest line; every message is recorded itself',
  'memberMailQueue/to': 'how each email went; the message and who it was for are recorded',
  mail: 'the Hub\'s own outgoing email; what caused it is recorded',
  memberMailCaps: 'the daily email count', officeAlerts: 'which office alerts went out', contractMail: 'which contract emails went out',
  passwordSetupLimits: 'counts of tries', signInLocks: 'one sign-in at a time', pushSent: 'which alerts went out',
  sheetState: 'the sheet\'s last copy', sheetRings: 'the sheet\'s heartbeat', sheetRingQueue: 'the sheet\'s heartbeat', sheetRingDays: 'the sheet\'s heartbeat',
  memberRows: 'a mark that a player has signed in; the sign-in is recorded', partFetches: 'the Owner\'s own table of who has their part',
  youtubeUse: 'search counts', youtubeSearches: 'kept searches', calendarLinks: 'a private calendar address, which is an access key',
  serverConfig: 'server switches, written by a workflow that keeps its own record', feedSecrets: 'access keys',
  // A player's own things: the privacy page says nobody else sees them.
  'markings/parts': 'a person\'s own marks', 'markings/parts/pages': 'a person\'s own marks', readerSetup: 'a person\'s own reader settings',
  library: 'a person\'s own library', 'library/files': 'a person\'s own library', 'library/setlists': 'a person\'s own library',
  'library/offers': 'a person\'s own library', 'library/turns': 'page turns', 'library/recordings': 'a person\'s own library',
  'turns/leads': 'page turns', partLayers: 'which principals may write on a part today',
};

/** The school's own collections. No orchestra writes them; if one ever did, the row names the fields and no values. */
export const SCHOOL = [
  'students', 'studentsPublic', 'studentIdMoves', 'contacts', 'attendance', 'schoolDayTardies', 'rosterOverrides', 'rosterOverridesPublic', 'progressNotes',
  'concertExcusals', 'concertCheckins', 'lessons', 'lessonsPublic', 'lessonLogMailQueue', 'juries', 'gradeMarks', 'gradeMailQueue', 'assignments',
  'assignmentSubmissions', 'assignmentResults', 'assignmentKeys', 'submissionReceiptsPublic', 'quizSubmissions', 'notifyQueue', 'bulletinQueue', 'absenceEmailQueue',
  'tripArrivals', 'tripPickups',
];

/** 'threads/p1/messages/m1' is 'threads/messages'. */
export const keyOf = (path: string) => path.split('/').filter((_, i) => i % 2 === 0).join('/');
export const isRecorded = (path: string) => !Object.hasOwn(IGNORED, keyOf(path)) && (keyOf(path) !== 'partLayers/pages' || /\/[os]0_[^/]*$/.test(path));

const col = (key: string): Col => Object.hasOwn(RECORDED, key) ? RECORDED[key] : { kind: 'other', noun: key, only: [] };

/* ── Values, in words ── */

/** Which collection an id field points at. */
const REF: Record<string, string> = {
  personnelId: 'personnel', personnelIds: 'personnel', saidYes: 'personnel', eventId: 'events', eventIds: 'events', concertId: 'events', copiedFrom: 'events',
  extraEventIds: 'events', pieceId: 'repertoire', pieceIds: 'repertoire', ensembleId: 'ensembles', ensembleIds: 'ensembles', assignedEnsembleIds: 'ensembles',
  contractId: 'contracts', templateId: 'contractTemplates', formId: 'signupForms',
};
/** Who saved it and when: the row says that itself. */
const STAMPS = new Set(['updatedAt', 'updatedBy', 'updatedByRole', 'createdAt', 'createdBy', 'createdByEmail', 'byEmail', 'addedAt', 'id', 'logId', 'changeLog']);
/** Never a value, in any collection, whatever it is filed under. */
const SECRET = /token|secret|password(?!Set$)|hash$|^googleSub$|uid$|apiKey/i;
const CLIP = 400;
const MAX_CHANGES = 30;
/** A very long text: its start, whole words, and how much is not here. */
const clip = (v: string) => { const s = v.length > CLIP ? v.slice(0, CLIP).replace(/\s+\S*$/, '') : v; return s === v ? v : `${s} (and ${(v.length - s.length).toLocaleString('en-US')} more letters, not kept here)`; };

export function when(ms: number, zone: string) {
  return new Date(ms).toLocaleString('en-US', { timeZone: zone, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
const day = (v: string) => new Date(`${v}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const clock = (v: string) => { const [h, m] = v.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
export function eventLabel(d: Data): string | undefined {
  const date = s(d.date), start = s(d.startTime);
  return both(s(d.title) ?? s(d.type), date && /^\d{4}-\d\d-\d\d$/.test(date) ? day(date) : date, start && /^\d\d:\d\d$/.test(start) ? clock(start) : start);
}
const millis = (v: unknown) => (v && typeof (v as { toMillis?: unknown }).toMillis === 'function' ? (v as { toMillis(): number }).toMillis() : null);
const plain = (v: unknown): v is Data => !!v && typeof v === 'object' && !Array.isArray(v) && millis(v) === null;
const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0) || (plain(v) && Object.keys(v).length === 0);

function words(f: string, v: unknown, n: NameOf, zone: string): string {
  if (empty(v)) return '';
  const ms = millis(v);
  if (ms !== null) return when(ms, zone);
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'number') {
    if (/Cents$/.test(f)) return `${v < 0 ? '-' : ''}$${(Math.abs(v) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    return /(^a|A)t$/.test(f) && v > 1e12 ? when(v, zone) : String(v);
  }
  if (Array.isArray(v)) return v.map(x => words(f, x, n, zone)).filter(Boolean).join(', ');
  if (plain(v)) {
    // A posted part is its name and when it was posted: its rights and its file are the Hub's own.
    if (f === 'memberParts') return `${s(v.label) ?? 'a part'}${empty(v.changedAt) ? '' : ` (${words('changedAt', v.changedAt, n, zone)})`}`;
    const parts = Object.entries(v).filter(([k, x]) => !empty(x) && !STAMPS.has(k) && !SECRET.test(k) && !/^(path|sha256)$/.test(k));
    return parts.map(([k, x]) => `${fieldWord(k).toLowerCase()} ${words(k, x, n, zone)}`).join('; ');
  }
  const t = String(v);
  if (t === 'Countersigned') return 'Signed by both';
  if (REF[f]) return n(`${REF[f]}/${t}`) ?? t;
  if (/^\d{4}-\d\d-\d\d$/.test(t)) return day(t);
  if (/^\d\d:\d\d$/.test(t)) return clock(t);
  // A file's download link carries its own key.
  return t.replace(/([?&]token=)[^&\s]+/g, '$1…');
}

/** Equal whatever order the keys came back in. */
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sorted = (v: unknown): unknown => Array.isArray(v) ? v.map(sorted)
  : plain(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : (millis(v) ?? v ?? null);

/** The record less the Hub's own stamps; 'equipment.tally' reaches one level in. */
function without(d: Data | undefined, quiet: string[] = []): Data | undefined {
  if (!d) return d;
  const out = { ...d };
  for (const q of quiet) {
    const [top, sub] = q.split('.');
    if (!sub) delete out[top];
    else if (plain(out[top])) { const rest = { ...out[top] }; delete rest[sub]; if (Object.keys(rest).length) out[top] = rest; else delete out[top]; }
  }
  return out;
}

function walk(before: Data, after: Data, at: string, c: Col, n: NameOf, zone: string, out: HistoryChange[]) {
  for (const k of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
    const f = at ? `${at}.${k}` : k;
    const was = before[k], now = after[k];
    if (same(was, now) || (empty(was) && empty(now)) || (!at && STAMPS.has(k))) continue;
    const top = f.split('.')[0];
    if (SECRET.test(k) || c.hush?.includes(top) || (c.only && !c.only.includes(top))) {
      // Only its name, once, however much of it moved.
      if (!out.some(x => x.f === top)) out.push({ f: top, was: '', now: '', hushed: true });
      continue;
    }
    if (plain(was) && plain(now)) { walk(was, now, f, c, n, zone, out); continue; }
    if (Array.isArray(was) && Array.isArray(now)) {
      const gone = was.filter(x => !now.some(y => same(x, y))), came = now.filter(y => !was.some(x => same(x, y)));
      out.push(gone.length || came.length
        ? { f, was: clip(words(k, gone, n, zone)), now: clip(words(k, came, n, zone)) }
        : { f, was: clip(words(k, was, n, zone)), now: clip(words(k, now, n, zone)) });
      continue;
    }
    out.push({ f, was: clip(words(k, was, n, zone)), now: clip(words(k, now, n, zone)) });
  }
}

/** Every record a row will want to name, found by asking for the words once with nobody known. */
export function namesWanted(path: string, before: Data | undefined, after: Data | undefined, zone: string): string[] {
  const asked = new Set<string>();
  rowOf(path, before, after, p => { if (p) asked.add(p); return undefined; }, zone);
  return [...asked].slice(0, 60);
}

/**
 * The row for one change, or null when it is not history. Whose change it was
 * is added by the function, which is the only one that can know.
 */
export function rowOf(path: string, before: Data | undefined, after: Data | undefined, n: NameOf, zone: string): Omit<HistoryRow, 'by'> | null {
  const key = keyOf(path);
  if (!isRecorded(path) || (!before && !after)) return null;
  // A link that was used, replaced or ran out. Sending one is the action.
  if (key === 'passwordSetup' && !after) return null;
  const c = col(key), d = after ?? before!, ids = path.split('/');
  const was = without(before, c.quiet), now = without(after, c.quiet);
  // Only the Hub's own stamps moved.
  if (before && after && c.quiet && same(was, now) && !same(before, after)) return null;
  const changes: HistoryChange[] = [];
  // A Send's log is who and when; the marks themselves are on the part.
  if (key !== 'partLayers/pages') walk(was ?? {}, now ?? {}, '', c, n, zone, changes);
  const act = !before ? 'create' : !after ? 'delete' : 'update';
  const pid = c.player === undefined ? undefined : c.player === '' ? ids[1] : c.player === '^' ? ids[1] : s(d[c.player]);
  const players = new Map<string, string>();
  const add = (id: string | undefined) => { if (id && !players.has(id)) players.set(id, n(`personnel/${id}`) ?? s(d.personnelName) ?? (key === 'personnel' ? s(d.name) : undefined) ?? ''); };
  add(pid);
  if (key === 'concertPersonnel') for (const id of touched(before, after)) add(id);
  const about = key === 'personnelContacts' ? n(`personnel/${ids[1]}`)
    : key === 'concertPersonnel' ? n(`events/${ids[1]}`)
    : key === 'personnel' ? c.label!(d, n)
    : key === 'directors' ? s(d.name) ?? ids[1]
    : key === 'settings' || key === 'pushSettings' ? ids[1]
    : c.label?.(d, n);
  return {
    kind: c.kind, act, col: key,
    // A password link's id is its own hash: never kept.
    doc: key === 'passwordSetup' ? 'passwordSetup' : path,
    ...(c.near ? { near: c.near(d, ids[1]) } : {}),
    ...(about ? { about: clip(about) } : {}),
    ...(players.size ? { players: [...players].slice(0, 20).map(([id, name]) => ({ id, name })) } : {}),
    ...(changes.length ? { changes: changes.slice(0, MAX_CHANGES) } : {}),
    ...(changes.length > MAX_CHANGES ? { more: changes.length - MAX_CHANGES } : {}),
  };
}

/** The players whose chair, part or place on a concert moved. */
function touched(before: Data | undefined, after: Data | undefined): string[] {
  const all = (d: Data | undefined) => new Set<string>(['saidYes', 'chairs', 'principals', 'doubles', 'partHolders'].flatMap(k => (Array.isArray(d?.[k]) ? d![k] as unknown[] : [])
    .flatMap(x => typeof x === 'string' ? [`${k}|${x}|`]
      : Array.isArray((x as Data)?.personnelIds) ? ((x as Data).personnelIds as string[]).map(p => `${k}|${p}|${(x as Data).pieceId}|${(x as Data).label}`)
      : [`${k}|${(x as Data)?.personnelId}|${JSON.stringify(sorted(x))}`])));
  const a = all(before), b = all(after);
  return [...new Set([...[...a].filter(x => !b.has(x)), ...[...b].filter(x => !a.has(x))].map(x => x.split('|')[1]))];
}

/* ── The sentence ── */

const FIELD: Record<string, string> = {
  baseRateCents: 'Pay', baseRateBasis: 'Paid by', amountCents: 'Amount', saidYes: 'Said yes', partHolders: 'Who plays which part', payMethod: 'How they are paid',
  payHandle: 'Where they are paid', w9Status: 'W-9', eventIds: 'Calls', eventId: 'Call', pieceIds: 'Music', pieceId: 'Piece', personnelId: 'Player', personnelIds: 'Players',
  rollTaken: 'Roll finished', memberParts: 'Parts posted', ensembleIds: 'Orchestra', ensembleId: 'Orchestra', assignedEnsembleIds: 'Orchestra', countersignedBy: 'Signed for the office by', countersignedAt: 'Signed for the office', emailFromSheet: 'Email on the sheet', lineItems: 'Extra pay',
  googleSub: 'Google account', boundUid: 'Sign-in account', passwordSet: 'Has a password', signedAt: 'Signed', extra: 'Other details', concertId: 'Concert', share: 'Shared with', at: 'Time', by: 'By',
};
/** A stored field's name, in words. */
export function fieldWord(f: string): string {
  const [top, ...rest] = f.split('.');
  const word = (k: string) => FIELD[k] ?? k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/ (At|Ids?|Url)$/, '').toLowerCase().replace(/^./, c => c.toUpperCase());
  const last = rest.at(-1);
  // A map's own keys (an ensemble's id) say nothing to a reader.
  return last && !/^[A-Za-z0-9]{20}$/.test(last) && last !== top ? `${word(top)}: ${word(last).toLowerCase()}` : word(top);
}

/**
 * The changes worth a line under a row's sentence. A field whose words are never kept is named where it CHANGED: on a record
 * that was added or deleted, and where the Hub only moved its own stamp, the name alone ("Lang changed") says nothing.
 */
export const worthALine = (r: Pick<HistoryRow, 'col' | 'act' | 'changes'>): HistoryChange[] => (r.changes ?? []).filter(c => r.col === 'serviceAttendance'
  ? !/^(status|personnelId|eventId)$/.test(c.f) // the sentence says them
  : !c.hushed || (r.act === 'update' && !/^(processedAt|expireAt|boundAt)$/.test(c.f)));
/** Posted parts on a row from before Jan 2, 2027, when each was kept with its rights and its role ("label Flute 1; rights c owned; …"). */
export const partsSaid = (v: string) => v.replace(/(?:changed at ([^;]+); )?label ([^;]+?)(?:; rights .*?)?(?:; role \w+|(?= \(and \d))/g, (_, at?: string, label?: string) => `${label}${at ? ` (${at})` : ''}`);

/**
 * A device with alerts on writes its record again each time the Hub opens (memberPush.ts, `register`): off, then on. Nobody
 * pressed either, so such a pair is not shown. Newest first, as the list is.
 */
export function withoutRenewals<R extends Pick<HistoryRow, 'col' | 'act' | 'email'> & { at: number }>(rows: R[]): R[] {
  const gone = new Set<R>();
  rows.forEach((on, i) => {
    if (on.col !== 'pushSubscriptions' || on.act !== 'create') return;
    const off = rows.slice(i + 1).find(r => r.col === on.col && r.act === 'delete' && r.email === on.email && !gone.has(r));
    if (off && on.at - off.at < 60_000) gone.add(on).add(off);
  });
  return rows.filter(r => !gone.has(r));
}

/** The same thing done over and over by one person, with nothing else between, is one line that says how many times. Newest first. */
export function folded<R extends HistoryRow & { at: number }>(rows: R[]): (R & { times?: number; since?: number })[] {
  const out: (R & { times?: number; since?: number })[] = [];
  for (const r of rows) {
    const last = out.at(-1);
    if (last && (r.act === 'did' || r.col === 'loginEvents') && last.act === r.act && whoWords(last) === whoWords(r) && sentence(last) === sentence(r)) Object.assign(last, { times: (last.times ?? 1) + 1, since: r.at });
    else out.push({ ...r });
  }
  return out;
}

/** What changed no record: the slug the app sends, in words. */
const DID: Record<string, string> = {
  'screen.open': 'opened', 'player.open': 'opened the card of', 'contract.open': 'opened the contract of', 'call.open': 'opened the call', 'history.open': 'opened the history of',
  print: 'printed', export: 'saved the file', 'file.open': 'opened the file', copy: 'copied with the button', share: 'shared', mail: 'started', 'playerview.open': 'opened the Player view as', 'sign-out': 'signed out', cleanup: 'ran',
  'personnel.view': 'opened Personnel', 'schedule.view': 'opened Schedule', 'roster.view': 'opened Roster', 'schedule.edit': 'saved the event', 'schedule.create': 'added the event',
  'part.replace': 'tried to replace a part, and it did not finish:', 'notes.save': 'saved a note', 'attendance.save': 'saved roll', 'member.open': 'opened their page', 'part.open': 'opened the part',
};
/** The same on a player's own page, where a note stands in the place of the name (historyOut.ts, `shown`). Save on an iPhone or iPad is its share sheet. */
const DID_OWN: Record<string, string> = { print: 'printed something', export: 'saved a file', 'file.open': 'opened a file', copy: 'copied something', share: 'saved or sent something', mail: 'started a message' };
export const DID_KIND = (slug: string): HistoryKind => /^(print|export|copy|share|mail)$/.test(slug) ? 'out' : slug === 'sign-out' ? 'access' : slug === 'part.replace' ? 'music' : 'opened';

const val = (r: HistoryRow, f: string, side: 'was' | 'now' = 'now') => r.changes?.find(c => c.f === f)?.[side] ?? '';
const one = (noun: string) => /^(contact details|contract wording|phone alerts)/.test(noun) ? noun : `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`;

/** What was done, without who or when: "marked Sam Example Excused, Rehearsal, Sat, Jan 2, 2027". */
export function sentence(r: HistoryRow): string {
  const said = r.players?.[0]?.name, who = said ? displayName(said) : 'a player', c = col(r.col);
  const about = r.about && r.about === said ? who : r.about; // kept "Last, First", said "First Last"
  if (r.act === 'did' && r.detail?.startsWith('(a player\u2019s page')) return `${DID_OWN[r.did ?? ''] ?? 'did something'} from their own page (what it was is not kept)`;
  if (r.act === 'did') return [DID[r.did ?? ''] ?? 'did something:', r.detail].filter(Boolean).join(' ');
  if (r.act === 'missed') return `${r.did === 'delete' ? 'may have deleted' : 'saved'} ${one(c.noun)}, and the details did not reach the history`;
  switch (r.col) {
    case 'serviceAttendance': {
      const on = about ? `, ${about}` : '';
      if (r.act === 'delete') return `cleared ${who}'s ${val(r, 'status', 'was') || 'roll'} mark${on}`;
      if (r.act === 'update' && val(r, 'status')) return `changed ${who} from ${val(r, 'status', 'was') || 'no mark'} to ${val(r, 'status')}${on}`;
      return val(r, 'status') ? `marked ${who} ${val(r, 'status')}${on}` : `saved ${who}'s roll mark again${on}`;
    }
    case 'contracts': {
      const shown = val(r, 'status'), to = shown === 'Signed by both' ? 'Countersigned' : shown;
      if (r.act === 'create') return `made a contract for ${about ?? who}${to && to !== 'Draft' ? ` (${shown})` : ''}`;
      if (r.act === 'delete') return `deleted ${about ?? who}'s contract`;
      if (to) return { Sent: `sent ${about ?? who} their contract`, Signed: `marked ${about ?? who}'s contract Signed`, Countersigned: `signed ${about ?? who}'s contract for the office`, Void: `voided ${about ?? who}'s contract` }[to] ?? `put ${about ?? who}'s contract back to ${to}`;
      return `changed ${about ?? who}'s contract`;
    }
    case 'payments': return r.act === 'create' ? `recorded a payment of ${val(r, 'amountCents') || 'no amount'} to ${about ?? who}`
      : r.act === 'delete' ? `deleted a payment of ${val(r, 'amountCents', 'was') || 'no amount'} to ${about ?? who}` : `changed a payment to ${about ?? who}`;
    case 'personnel': return r.act === 'create' ? `added ${about ?? who} to the roster` : r.act === 'delete' ? `deleted ${about ?? who} from the roster` : `changed ${about ?? who}'s roster entry`;
    case 'personnelContacts': return `${r.act === 'delete' ? 'deleted' : r.act === 'create' ? 'added' : 'changed'} ${about ?? who}'s contact details`;
    case 'concertPersonnel': return `${r.act === 'delete' ? 'deleted' : 'changed'} the chairs and parts of ${about ?? 'a concert'}`;
    case 'events': if (r.act === 'update' && r.changes?.length && r.changes.every(x => x.f.startsWith('rollTaken'))) return `finished roll, ${about ?? 'an event'}`; break;
    case 'threads/messages': return `sent a message (${who})`;
    case 'memberMailQueue': return r.act === 'delete' ? `cancelled a message to ${about ?? 'players'}` : r.act === 'create' ? `${val(r, 'sendAt') ? `set a message to go out ${val(r, 'sendAt')}` : 'sent a message'} to ${about ?? 'players'}` : `changed a message to ${about ?? 'players'}`;
    case 'memberRequests': return r.act === 'create' ? `sent the office a request (${about ?? who})` : r.act === 'delete' ? `took back ${about ?? who}'s request` : `answered ${about ?? who}'s request${val(r, 'status') ? `: ${val(r, 'status')}` : ''}`;
    case 'partLayers/pages': return `sent their marks to everyone with ${about ?? 'a part'}`;
    case 'recordingShares': return r.act === 'delete' ? `stopped sharing a recording of ${about ?? 'a piece'}` : `shared a recording of ${about ?? 'a piece'}${r.act === 'update' ? ' with other parts' : ''}`;
    case 'directors': if (r.act === 'update' && r.email && r.doc === `directors/${r.email}` && r.changes?.some(c => c.f === 'boundUid')) return 'set up their own sign-in';
      return r.act === 'create' ? `gave ${about ?? 'somebody'} a sign-in` : r.act === 'delete' ? `took away ${about ?? 'somebody'}'s sign-in` : `changed ${about ?? 'somebody'}'s sign-in entry`;
    case 'passwordSetup': return `sent ${about ?? 'somebody'} a link to choose a password`;
    case 'pushSubscriptions': return r.act === 'delete' ? 'turned off alerts on a device' : 'turned on alerts on a device';
    case 'loginEvents': return 'signed in';
  }
  return `${{ create: 'added', update: 'changed', delete: 'deleted' }[r.act]} ${about ? `the ${c.noun} ${about}` : one(c.noun)}`;
}

/** Who did it, as the screen says it. */
export function whoWords(r: Pick<HistoryRow, 'by' | 'email' | 'name'>): string {
  return r.by === 'person' ? r.name || r.email || 'Somebody' : { hub: 'The Hub, by itself', sheet: 'The Google Sheet', cleanup: 'The after-concert cleanup', unknown: 'No name came with this' }[r.by];
}

/**
 * What a row is found by. Each is stored as `t.<tag>: the row's time`, so "these, newest first" is one field's own
 * index, which Firestore keeps by itself: an index to deploy is one the deploy key may be refused (deploy-rules.yml).
 */
export const tag = { person: (email: string) => `e:${email.toLowerCase()}`, player: (id: string) => `p:${id}`, kind: (k: HistoryKind) => `k:${k}`, by: (b: HistoryBy) => `b:${b}`, doc: (path: string) => `d:${path}`, /** Everything but a screen or a card opened. */ done: 'done' };
export const tagsOf = (r: HistoryRow): string[] => [...new Set([
  tag.by(r.by), tag.kind(r.kind), tag.doc(r.doc), ...(r.email ? [tag.person(r.email)] : []), ...(r.players ?? []).map(p => tag.player(p.id)),
  ...(r.near ? [tag.doc(r.near)] : []), ...(r.kind === 'opened' ? [] : [tag.done]),
])];
export const tagged = <T>(r: HistoryRow, at: T): Record<string, T> => Object.fromEntries(tagsOf(r).map(t => [t, at]));
