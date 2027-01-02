import type { HistoryRow } from '../../shared/history';

declare const __ORG_PERSONNEL__: boolean;

/** The history screen's sample (#history), newest first. Everybody here is invented; gated as fixturesAdult.ts explains. */
const mins = (n: number) => Date.now() - n * 60_000;
const office = { by: 'person', email: 'office@example.org', name: 'Renata Villalobos', role: 'director' } as const;
const owner = { by: 'person', email: 'fixtures@local', name: 'Fixture Owner', role: 'owner' } as const;
const amara = [{ id: 'fx-p17', name: 'Okwuosa, Amara' }];
const herself = { by: 'person', email: 'amara.okwuosa@example.org', name: 'Okwuosa, Amara', role: 'member' } as const;
const CALL = 'Rehearsal, Sat, Jan 2, 2027, 7:00 PM';
const mark = { kind: 'roll', col: 'serviceAttendance', doc: 'serviceAttendance/fx-dress__fx-p17', near: 'events/fx-dress', about: CALL, players: amara } as const;

export const FIXTURE_HISTORY: (HistoryRow & { id: string; at: number })[] = __ORG_PERSONNEL__ && import.meta.env.VITE_FIXTURES ? ([
  { ...owner, at: mins(3), kind: 'opened', act: 'did', did: 'screen.open', col: 'activityLog', doc: 'activityLog/1', detail: 'History' },
  // Alerts renewed as the Hub opened: a pair the list leaves out.
  { ...owner, at: mins(4), kind: 'access', act: 'create', col: 'pushSubscriptions', doc: 'pushSubscriptions/1', changes: [{ f: 'staffEmail', was: '', now: 'fixtures@local' }] },
  { ...owner, at: mins(4) - 400, kind: 'access', act: 'delete', col: 'pushSubscriptions', doc: 'pushSubscriptions/1', changes: [{ f: 'staffEmail', was: 'fixtures@local', now: '' }] },
  // A player sending their parts to another app, one by one: one line.
  ...[8, 9, 11, 12].map(m => ({ ...herself, at: mins(m), kind: 'out', act: 'did', did: 'share', col: 'activityLog', doc: `activityLog/s${m}`, detail: '(a player\u2019s page: the name is not kept)' })),
  { ...owner, ...mark, at: mins(20), act: 'delete', changes: [{ f: 'status', was: 'Excused', now: '' }] },
  { ...office, at: mins(45), kind: 'out', act: 'did', did: 'print', col: 'activityLog', doc: 'personnel/fx-p17', players: amara, detail: 'Orchestra contract, Amara Okwuosa' },
  { by: 'sheet', at: mins(70), kind: 'roster', act: 'update', col: 'personnelContacts', doc: 'personnelContacts/fx-p17', about: 'Okwuosa, Amara', players: amara, changes: [{ f: 'emailFromSheet', was: '', now: 'amara.okwuosa.violin.and.viola@example.org' }, { f: 'payHandle', was: '', now: '', hushed: true }] },
  { ...office, at: mins(1500), kind: 'contracts', act: 'update', col: 'contracts', doc: 'contracts/fx-c-fx-p17', about: 'Okwuosa, Amara', players: amara, changes: [{ f: 'status', was: 'Draft', now: 'Sent' }, { f: 'baseRateCents', was: '$450.00', now: '$500.00' }, { f: 'position', was: 'Section', now: 'Principal' }, { f: 'endDate', was: '', now: 'Sat, Jan 9, 2027' }, { f: 'notes', was: 'Ask about parking.', now: '' }, { f: 'lineItems', was: '', now: 'label Doubling; amount $75.00' }] },
  { ...office, at: mins(1520), tappedAt: mins(1700), kind: 'pay', act: 'create', col: 'payments', doc: 'payments/fx-p', near: 'contracts/fx-c-fx-p17', about: 'Okwuosa, Amara', players: amara, changes: [{ f: 'amountCents', was: '', now: '$250.00' }, { f: 'method', was: '', now: 'zelle' }] },
  { by: 'unknown', claim: 'Renata Villalobos', at: mins(2900), kind: 'calendar', act: 'update', col: 'events', doc: 'events/fx-dress', about: CALL, changes: [{ f: 'location', was: 'Rehearsal Hall', now: 'The Performing Arts Center, Lower Level, Rehearsal Room B' }] },
  { ...office, ...mark, at: mins(3000), act: 'create', changes: [{ f: 'status', was: '', now: 'Excused' }] },
  { by: 'hub', at: mins(3010), kind: 'messages', act: 'missed', col: 'threads/messages', doc: 'threads/fx-p17/messages/1', players: amara },
  { ...office, at: mins(3020), kind: 'access', act: 'create', col: 'loginEvents', doc: 'loginEvents/1' },
] as (HistoryRow & { at: number })[]).map((r, i) => ({ ...r, id: String(i) })) : [];
