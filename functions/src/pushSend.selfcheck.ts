/**
 * The push SENDER (#push). Run:
 *   node --experimental-strip-types functions/src/pushSend.selfcheck.ts
 *
 * Drives handleEventChange with fakes and reads every message it would send:
 *   • a school-wide change reaches every device; an ensemble change only the
 *     devices following that ensemble;
 *   • each device gets its OWN language, and no student name or id rides along;
 *   • one change is sent once, however often the trigger is delivered;
 *   • a token FCM calls dead is deleted; a transient failure is not;
 *   • a change on another day, or one with no note, sends nothing;
 *   • with alerts closed to families, only staff devices are sent to.
 *   • a PLAYER's phone (#player-push, personnel orgs) hears a change to a
 *     service that calls them, by the player page's own answer (calledIds
 *     given the events, over the contracts a player can see), and nothing
 *     else: no name, no pay, never another player's change.
 */
import { handleEventChange, sendTestAlert, type FcmMessage, type PushDeps, type SendResult } from './pushSend.ts';
import { memberDevices, playersCalled } from './memberPush.ts';
import type { PushEventLike, PushSubscriptionDoc } from '../../src/shared/pushAlerts.ts';
import type { CalendarEvent, Contract } from '../../src/director/types.ts';
import { calledIds } from '../../src/director/personnel/personnelOrder.ts';
import { memberView } from '../../src/shared/memberView.ts';

let failures = 0;
function check(cond: unknown, msg: string) {
  if (!cond) { failures++; console.error(`  ✗ ${msg}`); }
}

function sub(id: string, ensembleIds: string[], lang: 'en' | 'es' = 'en', scope: 'all' | 'groups' = 'groups', staffEmail?: string) {
  const data: PushSubscriptionDoc = {
    token: `tok-${id}`, studentIds: ['stu-1'], ensembleIds, lang, scope, createdAt: 1, updatedAt: 1,
    ...(staffEmail ? { staffEmail } : {}),
  };
  return { id, data };
}

function harness(results: (token: string) => SendResult = () => ({ success: true }), familiesOpen: boolean | 'throws' = true) {
  const subs = [
    sub('symEn', ['sym']),
    sub('symEs', ['sym'], 'es'),
    sub('jazz', ['jazz']),
    sub('none', []),
    sub('staff', [], 'en', 'all', 'director@example.org'),
    sub('dead', ['sym']),
  ];
  const markers = new Set<string>();
  const sent: FcmMessage[] = [];
  const deleted: string[] = [];
  const deps: PushDeps = {
    async listSubscriptions() { return subs.filter(s => !deleted.includes(s.id)); },
    async familiesOpen() {
      if (familiesOpen === 'throws') throw new Error('unavailable');
      return familiesOpen;
    },
    async ensembleNames(ids) {
      const all: Record<string, string> = { sym: 'Symphony Orchestra', jazz: 'Jazz Band' };
      return Object.fromEntries(ids.filter(i => all[i]).map(i => [i, all[i]]));
    },
    async claimMarker(id) { if (markers.has(id)) return false; markers.add(id); return true; },
    async send(messages) { sent.push(...messages); return messages.map(m => results(m.token)); },
    async deleteSubscription(id) { deleted.push(id); },
    timeZone: 'America/New_York',
    publicUrl: 'https://example.org/hub/',
    icon: 'icon-192.png',
    // 3pm in Miami on Nov 3.
    now: () => new Date('2026-11-03T20:00:00Z'),
  };
  return { deps, sent, deleted, markers };
}

const before: PushEventLike = {
  date: '2026-11-03', type: 'Rehearsal', ensembleIds: ['sym'], status: 'Scheduled',
};
const cancelled = {
  ...before, status: 'Cancelled', changeNote: 'Cancelled',
  studentIds: ['STUDENT-ID-9'], guestPerformers: ['Rosa Student'], notes: 'Rosa Student is out',
} as unknown as PushEventLike;

/* Ensemble change: only Symphony devices + the staff 'all' device. */
{
  const h = harness();
  const r = await handleEventChange('e1', before, cancelled, h.deps);
  const tokens = h.sent.map(m => m.token).sort();
  check(r.kind === 'sent', 'a cancel today sends');
  check(JSON.stringify(tokens) === JSON.stringify(['tok-dead', 'tok-staff', 'tok-symEn', 'tok-symEs']),
    `ensemble change reaches only matching devices (got ${tokens.join(',')})`);
  const es = h.sent.find(m => m.token === 'tok-symEs')!;
  const en = h.sent.find(m => m.token === 'tok-symEn')!;
  check(es.data.body.startsWith('Hoy:') && en.data.body.startsWith('Today:'), 'each device in its own language');
  check(en.data.title === 'Symphony Orchestra rehearsal', `title names the group (got "${en.data.title}")`);
  check(en.data.url === 'https://example.org/hub/event/e1', 'tap opens the event page');
  const all = JSON.stringify(h.sent);
  check(!all.includes('Rosa') && !all.includes('STUDENT-ID-9') && !all.includes('stu-1'),
    'no student name or id in any message');
  check(h.sent.every(m => Object.keys(m.data).sort().join() === 'body,icon,tag,title,url'),
    'data-only messages carry exactly title, body, url, tag, icon');

  // Delivered again (at-least-once): nothing more goes out.
  const n = h.sent.length;
  const again = await handleEventChange('e1', before, cancelled, h.deps);
  check(again.kind === 'skipped' && again.reason === 'already-sent' && h.sent.length === n,
    'the same change is sent once');
}

/* School-wide change: every device. */
{
  const h = harness();
  await handleEventChange('e2', { ...before, ensembleIds: [] },
    { ...before, ensembleIds: [], status: 'Cancelled', changeNote: 'School closed' }, h.deps);
  check(h.sent.length === 6, `a school-wide change reaches every device (got ${h.sent.length})`);
  check(h.sent[0].data.title === 'Rehearsal', 'a school-wide rehearsal with no title still reads');
}

/* Dead tokens go; transient failures stay. */
{
  const h = harness(token =>
    token === 'tok-dead' ? { success: false, error: { code: 'messaging/registration-token-not-registered' } }
      : token === 'tok-symEs' ? { success: false, error: { code: 'messaging/internal-error' } }
        : { success: true });
  const r = await handleEventChange('e3', before, cancelled, h.deps);
  check(JSON.stringify(h.deleted) === JSON.stringify(['dead']), `only the dead token is deleted (got ${h.deleted})`);
  check(r.kind === 'sent' && r.sent === 2 && r.failed === 2 && r.removed === 1, 'counts add up');
}

/* Nothing to send. */
{
  const h = harness();
  await handleEventChange('e4', before, { ...cancelled, date: '2026-11-04' }, h.deps);
  await handleEventChange('e5', before, { ...before, location: 'Room 9' }, h.deps);
  await handleEventChange('e6', before, undefined, h.deps);
  check(h.sent.length === 0 && h.markers.size === 0, 'another day, no note, or a delete: nothing sent or marked');
}

/* Alerts closed to families: a school-wide change reaches only the staff
   device. "Close alerts to families" stops phones that already signed up. */
{
  const h = harness(undefined, false);
  const r = await handleEventChange('e7', { ...before, ensembleIds: [] },
    { ...before, ensembleIds: [], status: 'Cancelled', changeNote: 'School closed' }, h.deps);
  const tokens = h.sent.map(m => m.token);
  check(JSON.stringify(tokens) === JSON.stringify(['tok-staff']), `families closed: staff device only (got ${tokens.join(',')})`);
  check(r.kind === 'sent' && r.recipients === 1, 'families closed: one recipient counted');

  // The switch cannot be read: families fail closed, staff still hear it.
  const u = harness(undefined, 'throws');
  await handleEventChange('e8', { ...before, ensembleIds: [] },
    { ...before, ensembleIds: [], status: 'Cancelled', changeNote: 'School closed' }, u.deps);
  const got = u.sent.map(m => m.token);
  check(JSON.stringify(got) === JSON.stringify(['tok-staff']), `unreadable switch: staff device only (got ${got.join(',')})`);
}

/* The staff test alert. */
{
  const h = harness();
  const r = await sendTestAlert(sub('mine', [], 'es', 'all'), h.deps);
  check(r.ok && h.sent.length === 1 && h.sent[0].data.title === 'Alerta de prueba', 'test alert, in the device language');
}

/* Players (#player-push). One concert today and its rehearsal this morning;
   one contract per player, every way a contract can call (or not). */
{
  const today = '2026-11-03';
  const concert = { id: 'k1', date: today, type: 'Concert', title: 'Fall Concert', ensembleIds: ['orch'], status: 'Scheduled' } as CalendarEvent;
  const rehearsal = { id: 'r1', date: today, type: 'Rehearsal', ensembleIds: ['orch'], status: 'Scheduled' } as CalendarEvent;
  const later = { id: 'k2', date: '2026-12-01', type: 'Concert', ensembleIds: ['orch'], status: 'Scheduled' } as CalendarEvent;
  const events = [concert, rehearsal, later];
  const pay = { baseRateCents: 25000, personnelName: 'Sam Paidwell', lineItems: [{ label: 'Cartage', amountCents: 4000 }] };
  const contracts = [
    { personnelId: 'named', status: 'Sent', eventIds: ['k1'], ...pay },      // names the concert
    { personnelId: 'season', status: 'Signed', ensembleIds: ['orch'] },     // a season contract
    { personnelId: 'draft', status: 'Draft', eventIds: ['k1'] },            // never sent: the player sees nothing
    { personnelId: 'void', status: 'Void', eventIds: ['k1'] },
    { personnelId: 'other', status: 'Signed', eventIds: ['k2'] },           // another concert only
  ];
  const calledK1 = playersCalled(contracts, concert, events);
  check(JSON.stringify([...calledK1].sort()) === JSON.stringify(['named', 'season']),
    `the concert calls its named and season players, not a Draft or Void one (got ${[...calledK1]})`);
  const calledCancelled = playersCalled(contracts, { ...concert, status: 'Cancelled' } as CalendarEvent, events);
  check(JSON.stringify([...calledCancelled].sort()) === JSON.stringify(['named', 'season']),
    'a CANCELLED service still reaches the players it called (the trigger hands over the event as changed)');
  const calledR1 = playersCalled(contracts, rehearsal, events);
  check(calledR1.has('named') && calledR1.has('season') && !calledR1.has('other') && !calledR1.has('draft'),
    `a concert's contract calls its player to that morning's rehearsal, given the events (got ${[...calledR1]})`);

  const raw = [
    { id: 'p-named', data: { token: 'tok-named', personnelId: 'named', createdAt: 1, updatedAt: 1 } },
    { id: 'p-season', data: { token: 'tok-season', personnelId: 'season', createdAt: 1, updatedAt: 1 } },
    { id: 'p-draft', data: { token: 'tok-draft', personnelId: 'draft', createdAt: 1, updatedAt: 1 } },
    { id: 'p-other', data: { token: 'tok-other', personnelId: 'other', createdAt: 1, updatedAt: 1 } },
    sub('staff', [], 'en', 'all', 'director@example.org'),
    sub('family', []),
  ] as unknown as { id: string; data: Record<string, unknown> }[];
  check(JSON.stringify(memberDevices(raw, calledK1).map(d => d.id)) === JSON.stringify(['p-named', 'p-season']),
    'only the called players\' devices: never another player\'s, a staff device or a family device');

  const h = harness();
  const deps: PushDeps = { ...h.deps, familiesOpen: async () => true, listSubscriptions: async () => memberDevices(raw, calledK1) };
  const r = await handleEventChange('k1', concert, { ...concert, status: 'Cancelled', changeNote: 'Cancelled: snow' } as PushEventLike, deps);
  const tokens = h.sent.map(m => m.token).sort();
  check(r.kind === 'sent' && JSON.stringify(tokens) === JSON.stringify(['tok-named', 'tok-season']),
    `a cancelled concert today buzzes exactly its players (got ${tokens.join(',')})`);
  const words = JSON.stringify(h.sent.map(m => m.data)); // the token is the address, not the words
  check(!/Paidwell|25000|250\.00|Cartage|4000|named|season/.test(words), 'no name, no pay and no roster id in a player\'s alert');
  check(h.sent.every(m => m.data.title === 'Fall Concert' && m.data.body === 'Today: Cancelled: snow'),
    'a player\'s alert is the event\'s title and the change note');
  const n = h.sent.length;
  const again = await handleEventChange('k1', concert, { ...concert, status: 'Cancelled', changeNote: 'Cancelled: snow' } as PushEventLike, deps);
  check(again.kind === 'skipped' && h.sent.length === n, 'a player\'s alert is sent once');

  // The reach IS the player page's answer, for every event, a school-wide one
  // (no ensembleIds) included: each player's page reads its own contracts
  // through memberView and asks calledIds (MemberApp, memberPart).
  const wide = { id: 's1', date: today, type: 'Other', title: 'Open House', status: 'Scheduled' } as CalendarEvent;
  const allEvents = [...events, wide];
  const all = [...contracts, { personnelId: 'wide', status: 'Signed', eventIds: ['s1'] }];
  const docs = all.map((d, i) => ({ id: `c${i}`, data: d as Record<string, unknown> }));
  const people = [...new Set(all.map(c => c.personnelId))];
  const disagree: string[] = [];
  for (const e of [...allEvents, { ...concert, status: 'Cancelled' } as CalendarEvent]) {
    const push = playersCalled(all, e, allEvents);
    for (const p of people) {
      const page = calledIds(memberView(p, undefined, undefined, docs, []).contracts as unknown as Contract[], e, allEvents).has(p);
      if (push.has(p) !== page) disagree.push(`${e.id}/${p}`);
    }
  }
  check(disagree.length === 0, `the alert reaches exactly who each player's page calls, event by event (disagree: ${disagree.join(',')})`);
  const hw = harness();
  const wideDevices = memberDevices([...raw, { id: 'p-wide', data: { token: 'tok-wide', personnelId: 'wide', createdAt: 1, updatedAt: 1 } }],
    playersCalled(all, wide, allEvents));
  const rw = await handleEventChange('s1', wide, { ...wide, changeNote: 'Moved to the lobby' } as PushEventLike,
    { ...hw.deps, familiesOpen: async () => true, listSubscriptions: async () => wideDevices });
  check(rw.kind === 'sent' && JSON.stringify(hw.sent.map(m => m.token)) === JSON.stringify(['tok-wide']),
    `a school-wide event (no ensembleIds) buzzes the players it calls and no one else (got ${hw.sent.map(m => m.token).join(',')})`);
}

/* AISO's bundle (personnelIndex.ts): its pushOnEventChange is the players'
   sender (handleEventChange over memberDevices / playersCalled, across the
   player page's window, callsUntil); the staff test alert stays re-exported. */
{
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./personnelIndex.ts', import.meta.url), 'utf8');
  check(/export\s*\{\s*pushTestAlert\s*\}\s*from\s*'\.\/index\.ts'/.test(src), 'personnelIndex.ts exports pushTestAlert');
  check(!/export\s*\{[^}]*\bpushOnEventChange\b[^}]*\}\s*from/.test(src), "personnelIndex.ts does not re-export the school's sender");
  check(/export const pushOnEventChange = firestore\s*\.document\('events\/\{eventId\}'\)\s*\.onUpdate\([\s\S]{0,400}handleEventChange\([\s\S]{0,120}memberPushDeps\(/.test(src),
    'personnelIndex.ts: pushOnEventChange sends through handleEventChange with the players\' reach');
  check(/playersCalled\(/.test(src) && /memberDevices\(/.test(src) && /callsUntil\(today\)/.test(src),
    "the players' reach is calledIds over the player page's own window");
}

if (failures > 0) {
  console.error(`push sender self-check FAILED (${failures})`);
  process.exit(1);
}
console.log('push sender self-check: ok');
