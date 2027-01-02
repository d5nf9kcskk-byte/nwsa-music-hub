/**
 * Web push (#push) — pins the promises the push feature makes. Run:
 *   npx tsx src/shared/pushAlerts.selfcheck.ts
 *
 *   1. No client can write the send path: `pushSent` and `mail` are denied,
 *      and no rule opens a collection a send could be queued through.
 *   2. The subscription key allowlists in pushAlerts.ts match firestore.rules.
 *   3. A school-wide change reaches every subscription; an ensemble change
 *      reaches only the subscriptions following that ensemble.
 *   4. No student name, id or roster detail ever appears in a payload.
 *   5. Family subscriptions are refused while familiesOpen is false: the
 *      family clause is gated on the switch, the switch reads `== true`, and
 *      only Owner/Director may flip it.
 *   6. Subscriptions are never readable by a client.
 *   7. A player's phone (#player-push, AISO only): the member clause is in
 *      the GENERATED firestore.aiso.rules and nowhere in the school's rules;
 *      it is the signed-in player's own (isMemberOf), exactly
 *      MEMBER_SUB_KEYS, at its token's hash, with no read and no update. The
 *      player page never offers it in Player view, and Sign out turns it
 *      off before the session ends.
 * (The CSP's FCM origins are pinned by scripts/csp.selfcheck.mjs, which needs
 * the built index.html.)
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  FAMILY_SUB_KEYS, MEMBER_SUB_KEYS, STAFF_SUB_KEYS, buildPushPayload, changeFingerprint, isSubscriptionDocId,
  pushWorthy, subscriptionDocId, subscriptionReaches, todayInZone,
  type PushEventLike,
} from './pushAlerts.ts';

const here = dirname(fileURLToPath(import.meta.url));
const rules = readFileSync(resolve(here, '../../firestore.rules'), 'utf8');
const aisoRules = readFileSync(resolve(here, '../../firestore.aiso.rules'), 'utf8');

let failures = 0;
function check(cond: unknown, msg: string) {
  if (!cond) { failures++; console.error(`  ✗ ${msg}`); }
}

/** The body of `function name(...) { ... }` or `match /path { ... }` in the rules. */
function block(header: RegExp, text: string = rules): string {
  const m = header.exec(text);
  if (!m) return '';
  let depth = 0;
  let start = -1;
  for (let i = m.index + m[0].length; i < text.length; i++) {
    if (text[i] === '{') { if (depth++ === 0) start = i; }
    else if (text[i] === '}') { if (--depth === 0) return text.slice(start, i + 1); }
  }
  return '';
}

function hasOnlyList(body: string): string[] {
  const m = body.match(/hasOnly\(\[([^\]]+)\]\)/);
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]).sort() : [];
}
function hasAllList(body: string): string[] {
  const m = body.match(/hasAll\(\[([^\]]+)\]\)/);
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]).sort() : [];
}

/* ── 1. The send path ──────────────────────────────────────────────────── */
check(/match \/pushSent\/\{doc\}\s*\{\s*allow read, write: if false;\s*\}/.test(rules),
  'pushSent must be denied to every client (a client marker could SUPPRESS a real alert)');
check(/match \/mail\/\{doc\}\s*\{\s*allow read, write: if false;\s*\}/.test(rules),
  'mail must stay denied to every client');
check(!/match \/push(Queue|Outbox|Sends?|Requests?)\b/.test(rules),
  'no client-writable push queue may exist: only the Cloud Functions send');

/* ── 2. Key allowlists ─────────────────────────────────────────────────── */
const staffFn = block(/function pushStaffSub\(/);
const familyFn = block(/function pushFamilySub\(/);
check(staffFn, 'firestore.rules has pushStaffSub()');
check(familyFn, 'firestore.rules has pushFamilySub()');
const staffKeys = [...STAFF_SUB_KEYS].sort();
const familyKeys = [...FAMILY_SUB_KEYS].sort();
check(JSON.stringify(hasOnlyList(staffFn)) === JSON.stringify(staffKeys),
  `staff hasOnly matches STAFF_SUB_KEYS (rules: ${hasOnlyList(staffFn)})`);
check(JSON.stringify(hasAllList(staffFn)) === JSON.stringify(staffKeys),
  'staff hasAll matches STAFF_SUB_KEYS (exact key set)');
check(JSON.stringify(hasOnlyList(familyFn)) === JSON.stringify(familyKeys),
  `family hasOnly matches FAMILY_SUB_KEYS (rules: ${hasOnlyList(familyFn)})`);
check(JSON.stringify(hasAllList(familyFn)) === JSON.stringify(familyKeys),
  'family hasAll matches FAMILY_SUB_KEYS (exact key set, which is also the honeypot)');
check(!familyKeys.includes('staffEmail' as never), 'a family subscription carries no staffEmail');
check(/d\.scope == 'groups'/.test(familyFn), 'a family subscription cannot ask for scope "all"');
check(/students\/\$\(d\.studentIds\[0\]\)/.test(familyFn), 'a family subscription is anchored on a real student doc');
const shaped = block(/function pushSubShaped\(/);
check(/hashing\.sha256\(d\.token\)\.toHexString\(\)\.lower\(\) == subId/.test(shaped),
  'doc id must be the SHA-256 of the token, recomputed by the rules');
check(/d\.studentIds\.size\(\) <= 8/.test(shaped) && /d\.ensembleIds\.size\(\) <= 40/.test(shaped),
  'bounded arrays');
check(/d\.staffEmail == request\.auth\.token\.email/.test(staffFn) && /isKnownRole\(\)/.test(staffFn),
  'a staff subscription is the signed-in, known-role person\'s own');

/* ── 5. The families switch ────────────────────────────────────────────── */
check(/return pushFamiliesOpen\(\)/.test(familyFn), 'the family clause is gated on pushFamiliesOpen() first');
const openFn = block(/function pushFamiliesOpen\(/);
check(/get\('familiesOpen', false\) == true/.test(openFn) && /exists\(/.test(openFn),
  'familiesOpen must read `== true`, default false, and an absent doc means closed');
const settings = block(/match \/pushSettings\/global/);
check(/allow write: if isStaff\(\)/.test(settings), 'only Owner/Director can flip familiesOpen');
const subs = block(/match \/pushSubscriptions\/\{subId\}/);
check(/allow update: if pushStaffSub\(subId\)/.test(subs) && !/allow update:[^;]*pushFamilySub/.test(subs),
  'families have no update path (a second subscribe is a delete + create)');

/* ── 6. No reads ───────────────────────────────────────────────────────── */
check(/allow read: if false;/.test(subs), 'pushSubscriptions: allow read: if false');
check(!/allow (get|list|read)[^;]*if (true|isStaff|isKnownRole|signedIn)/.test(subs),
  'no role may read pushSubscriptions');

/* ── 7. A player's phone (#player-push, AISO only) ───────────────────── */
check(!/pushMemberSub/.test(rules), "the school's firestore.rules has no member clause (gate-rules.mjs adds it for AISO)");
const memberFn = block(/function pushMemberSub\(/, aisoRules);
const memberKeys = [...MEMBER_SUB_KEYS].sort();
check(memberFn, 'firestore.aiso.rules has pushMemberSub() (run node scripts/gate-rules.mjs)');
check(JSON.stringify(hasOnlyList(memberFn)) === JSON.stringify(memberKeys),
  `player hasOnly matches MEMBER_SUB_KEYS (rules: ${hasOnlyList(memberFn)})`);
check(JSON.stringify(hasAllList(memberFn)) === JSON.stringify(memberKeys), 'player hasAll matches MEMBER_SUB_KEYS (exact key set)');
check(/isMemberOf\(d\.personnelId\)/.test(memberFn) && /d\.personnelId\.size\(\) > 0/.test(memberFn),
  "a player's device names their OWN roster row (isMemberOf: an honoured, tied sign-in)");
check(/hashing\.sha256\(d\.token\)\.toHexString\(\)\.lower\(\) == subId/.test(memberFn) && /d\.token\.size\(\) <= 4096/.test(memberFn),
  "a player's device sits at its own token's hash, and the token is bounded");
const aisoSubs = block(/match \/pushSubscriptions\/\{subId\}/, aisoRules);
check(/allow create: if pushMemberSub\(subId\) \|\| pushStaffSub\(subId\) \|\| pushFamilySub\(subId\);/.test(aisoSubs),
  'AISO: a player may create their device, checked first');
check(/allow read: if false;/.test(aisoSubs) && !/allow update:[^;]*pushMemberSub/.test(aisoSubs),
  'AISO: a player reads no device and updates none (turning on again is a delete + create)');
{
  const src = (f: string) => readFileSync(resolve(here, '..', f), 'utf8');
  // In the This phone group (#player-groups): the guard opens the group, and the page has one MemberAlerts, inside it.
  const appSrc = src('director/member/MemberApp.tsx');
  check(/\{!preview && view && personnelId && \(\s*(?:<div className="dir-member-group">(?:(?!\)\}\n)[\s\S]){0,600}?)?<MemberAlerts\b/.test(appSrc) && appSrc.split('<MemberAlerts').length === 2,
    'the player page offers alerts, never in Player view (staff must not sign their phone up as a player)');
  check(/if \(offMemberAlerts\) await Promise\.race\(\[offMemberAlerts\(\)[\s\S]{0,120}\]\);\s*const fs = db, a = auth;\s*const problems = await signOutSteps\(\{\s*signOut: \(\) => signOut\(a\),/.test(src('director/components/AuthGate.tsx')),
    'Sign out turns a player\'s alerts off before the session ends');
  check(/if \(!u\) \{[^\n]*offMemberAlerts\?\.\(\)/.test(src('director/components/AuthGate.tsx')),
    'a session that ends any other way turns the player\'s alerts off too (the auth listener)');
  {
    // The light player door (PersonnelEntry.tsx) skips the staff app, not the
    // gate: the page opens inside AuthGate and signs out with AuthGate's own
    // signOut, so both turn-offs above run on that path too.
    const entry = src('director/PersonnelEntry.tsx');
    check(/<AuthGate>\s*\{\(user, signOut\) => <PlayerOrHandOff user=\{user\} signOut=\{signOut\}/.test(entry)
      && /<MemberApp user=\{user\} signOut=\{signOut\} \/>/.test(entry),
      'the light player door opens the page inside AuthGate with its sign-out, so alerts are turned off there too');
  }
  check(/If you turn on alerts on your phone, the address the Hub uses to reach that phone[^<]*deletes it\. If the phone has no signal then, it is deleted the next time the Hub opens\./.test(src('public/PlayerPrivacy.tsx')),
    'the players\' privacy page says the Hub keeps a phone\'s alerts address, and when it is deleted');
  // The player's own phone (member/memberPush.ts, member/MemberAlerts.tsx).
  const mp = src('director/member/memberPush.ts');
  const on = mp.slice(mp.indexOf('export async function turnOnMemberAlerts'), mp.indexOf('let refreshing')).replace(/\/\/[^\n]*/g, '');
  const ask = on.indexOf('await Notification.requestPermission()');
  check(ask > 0 && on.indexOf("'Notification' in window") > 0 && on.indexOf("'Notification' in window") < ask
    && on.indexOf('canKeepId()') > 0 && on.indexOf('canKeepId()') < ask && on.indexOf('await') === ask,
    'Turn on checks the phone can get alerts and can keep the record id before it asks, and asks first (iPhone asks only inside the tap)');
  const reg = mp.slice(mp.indexOf('async function register'), mp.indexOf('export async function turnOnMemberAlerts'));
  check(reg.indexOf('await setDoc(') > 0 && reg.indexOf('localStorage.setItem(KEY, id)') > reg.indexOf('await setDoc(')
    && /catch \{[\s\S]{0,160}await deleteDoc\(doc\(db, 'pushSubscriptions', id\)\)[\s\S]{0,80}throw new Error\('no-storage'\)/.test(reg),
    'the id is kept only once the record is written, and a record the phone cannot find again is deleted');
  check(/export function refreshMemberAlerts[\s\S]*Notification\.permission !== 'granted'[\s\S]*turnOffMemberAlerts\(\)[\s\S]*await register\(who\)/.test(mp),
    'a phone with alerts on writes its record again for its current token (the sender deletes a dead token\'s record)');
  const card = src('director/member/MemberAlerts.tsx');
  check(/const support = client \? client\.pushSupport\(\) : null;/.test(card) && /\) : support === 'ok' \? \(/.test(card),
    'no Turn on button until the push client has said what this phone can do');
  check(/useState<boolean \| null>\(\(\) => \(memberAlertsId\(\) \? null : false\)\)/.test(card)
    && /if \(memberAlertsId\(\)\) \{\s*refreshMemberAlerts\(personnelId\)/.test(card),
    'the card says on only once the record is back for this phone, not from the stored id alone');
  check(/const offMemberAlerts = __ORG_PERSONNEL__\s*\?\s*\(\) => import\('\.\.\/member\/memberPush'\)/.test(src('director/components/AuthGate.tsx')),
    'AuthGate loads the player alerts code only in a personnel build (the school bundle stays byte-identical)');
}

/* ── 3. Reach ──────────────────────────────────────────────────────────── */
const symphony = { scope: 'groups' as const, ensembleIds: ['sym'] };
const jazz = { scope: 'groups' as const, ensembleIds: ['jazz', 'combo'] };
const none = { scope: 'groups' as const, ensembleIds: [] };
const staffAll = { scope: 'all' as const, ensembleIds: [] };
for (const s of [symphony, jazz, none, staffAll]) {
  check(subscriptionReaches(s, []), 'a school-wide change (no ensembles) reaches every subscription');
  check(subscriptionReaches(s, undefined), 'missing ensembleIds = school-wide');
}
check(subscriptionReaches(symphony, ['sym']), 'Symphony change reaches a Symphony device');
check(!subscriptionReaches(jazz, ['sym']), 'Symphony change does NOT reach a Jazz-only device');
check(!subscriptionReaches(none, ['sym']), 'Symphony change does NOT reach a device with no ensembles');
check(subscriptionReaches(jazz, ['sym', 'combo']), 'a shared block reaches either group');
check(subscriptionReaches(staffAll, ['sym']), "a staff 'all' device hears every change");

/* ── Which changes push ────────────────────────────────────────────────── */
const today = '2026-11-03';
const base: PushEventLike = { id: 'e1', date: today, type: 'Rehearsal', ensembleIds: ['sym'], status: 'Scheduled' };
check(pushWorthy(base, { ...base, status: 'Cancelled', changeNote: 'Cancelled' }, today), 'a cancel today pushes');
check(pushWorthy(base, { ...base, startTime: '16:00', changeNote: 'Changed — 4:00' }, today), 'a move today pushes');
check(!pushWorthy(base, { ...base, date: '2026-11-04', changeNote: 'Cancelled' }, today), 'tomorrow does not push');
check(!pushWorthy({ ...base, changeNote: 'Cancelled' }, { ...base, changeNote: 'Cancelled', notes: 'x' } as PushEventLike, today),
  'an unrelated edit to an already-changed event does not push again');
check(!pushWorthy({ ...base, changeNote: 'Cancelled' }, { ...base, changeNote: undefined }, today),
  '"Back to normal" (note cleared) does not push');
check(!pushWorthy(base, { ...base, changeNote: '   ' }, today), 'a blank note does not push');
check(changeFingerprint({ ...base, changeNote: 'A' }) !== changeFingerprint({ ...base, changeNote: 'B' }),
  'two different notes are two different changes');
// 9:30pm in Miami on Nov 3 is already Nov 4 in UTC.
check(todayInZone('America/New_York', new Date('2026-11-04T02:30:00Z')) === '2026-11-03',
  "today is the ORG's date, not UTC's");

/* ── 4. No student data in a payload ───────────────────────────────────── */
const loaded = {
  ...base,
  changeNote: 'Moved to Room 214',
  studentIds: ['STUDENTID123'],
  attendanceStudentIds: ['AUDIENCEID456'],
  guestPerformers: ['Guesty McGuestface'],
  performers: [{ name: 'Rosa Student' }],
  notes: 'Private: Rosa Student will be late',
  changeFrom: { startTime: '15:00' },
} as unknown as PushEventLike;
for (const lang of ['en', 'es'] as const) {
  const p = buildPushPayload(loaded, { sym: 'Symphony Orchestra' }, lang, 'https://example.org/hub/');
  const text = JSON.stringify(p);
  for (const leak of ['STUDENTID123', 'AUDIENCEID456', 'Guesty', 'Rosa', 'Private']) {
    check(!text.includes(leak), `payload (${lang}) must not carry "${leak}"`);
  }
  check(p.title.includes('Symphony Orchestra'), `payload (${lang}) names the ensemble`);
  check(p.body.includes('Moved to Room 214'), `payload (${lang}) carries the change note`);
  check(p.url === 'https://example.org/hub/event/e1', `payload (${lang}) opens the event page`);
}
check(buildPushPayload(loaded, {}, 'es', 'https://x/').body.startsWith('Hoy\u00a0· '), 'Spanish app words');

/* ── Doc ids ───────────────────────────────────────────────────────────── */
const id = await subscriptionDocId('abc');
check(id === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'doc id = hex SHA-256 of the token');
check(isSubscriptionDocId(id) && !isSubscriptionDocId('../students/x'), 'doc id shape');

// ── No dead doors on a personnel build (INFO-11) ─────────────────────────
// A personnel org's same-day sender reaches PLAYERS only (#player-push), and it
// builds no feed files and deploys no staffFeed. Its office has its own door,
// for messages and requests (#office-push, below). Offering the school's Phone alerts,
// Subscribe, Changes only, My calendar or "+ My calendar" there is a promise
// nothing keeps: staff believe a same-day change reaches them, and it never
// does.
{
  const src = (f: string) => readFileSync(resolve(here, '..', f), 'utf8');
  check(/if \(!__ORG_SERVER_FUNCTIONS__ \|\| __ORG_PERSONNEL__\) return null;/.test(src('director/components/PushAlertsPanel.tsx')),
    'PushAlertsButton renders nothing on a personnel build');
  const sched = src('director/schedule/ScheduleView.tsx');
  // The top of the Calendar is written twice, once per kind of org
  // (#quiet-pages): the first half is the personnel build's, which an open event takes the place of (#view-first).
  const [, theirs = '', school = ''] = sched.match(/\{__ORG_PERSONNEL__ \? \(page!\.id \? \(\n {8}<EventView\n[\s\S]*?\n {6}\) : \(\n {8}<div className="dir-cal-toolbar">([\s\S]*?)\n {6}\)\) : \(\n([\s\S]*?)\n {6}\)\}\n/) ?? [];
  const once = (part: string) => sched.split(part).length === 2 && school.includes(part) && !theirs.includes(part);
  check(theirs.includes('setQuickAdding(true)') && once('<FilteredCalendarSubscribe'),
    'ScheduleView: Subscribe and Changes only are hidden on a personnel build');
  // Its one calendar is the private link (#member-calendar), which the school's half never shows.
  check(theirs.includes('<CalendarSync className="dir-tool-btn" />') && !school.includes('<CalendarSync'),
    'ScheduleView: a personnel build syncs by the private link, the school by its own feeds');
  check(once('setMyCalOpen(v => !v)'),
    'ScheduleView: My calendar is hidden on a personnel build');
  check(/\{!__ORG_PERSONNEL__ && me\?\.email && !assistantMode/.test(sched),
    'ScheduleView: "+ My calendar" is hidden on a personnel build');
  // The panels themselves, wherever they are opened, so the build drops them.
  check(once('{myCalOpen && <div className="dir-more-wide"><MyCalendarFeedPanel /></div>}'),
    'ScheduleView: the My calendar panel is not built on a personnel build');
  check(/\{!__ORG_PERSONNEL__ && pushOpen && <PushAlertsPanel /.test(src('director/DirectorApp.tsx')),
    'DirectorApp: the Phone alerts panel is not built on a personnel build');
  // The office's alerts (#office-push): one row in the side menu and one in the phone menu (#one-nav), personnel builds only.
  const app = src('director/DirectorApp.tsx');
  check(app.split('<OfficeAlertsButton').length === 3 && /<OfficeAlertsButton user=\{user\} me=\{me\} rail \/>/.test(app)
    && /const OfficeAlertsButton = __ORG_PERSONNEL__ \? lazy\(/.test(app), 'DirectorApp: Alerts on this device is in both menus, and only on a personnel build');
  const office = src('director/office/OfficeAlerts.tsx');
  check(/if \(!mine\) return null;/.test(office) && /const mine = runsTheOffice\(me\);/.test(office), 'only an Owner or Admin is offered it: the sender reaches nobody else');
  const mp = src('director/member/memberPush.ts');
  const rec = mp.match(/: \{ token, studentIds[^}]*\}/)?.[0] ?? '';
  check(STAFF_SUB_KEYS.every(k => new RegExp(`\\b${k}\\b`).test(rec)) && rec.split(',').length === STAFF_SUB_KEYS.length, `an admin's device writes exactly the staff record the rules take (${rec})`);
  for (const shell of ['director/assistant/AssistantApp.tsx', 'director/classroom/ClassroomTeacherApp.tsx']) {
    check(/\{__ORG_PERSONNEL__ \? null : <div style=\{\{ marginTop: 32 \}\}><MyCalendarFeedPanel \/><\/div>\}/.test(src(shell)),
      `${shell}: no My calendar panel on a personnel build`);
  }
  check(/\{!__ORG_PERSONNEL__ && tab === 'lessons' && <div style=\{\{ marginTop: 32 \}\}><MyCalendarFeedPanel/.test(src('director/teacher/TeacherApp.tsx')),
    'TeacherApp: no My calendar panel on a personnel build');
  check(/\{!__ORG_PERSONNEL__ && iOwnTimeslots && canHoldAppointmentsFeed && <SignupAppointmentsFeedPanel/.test(src('director/signups/SignupsView.tsx')),
    'SignupsView: no appointments calendar panel on a personnel build');
}

// ── A personnel build says Updated, never the note (#player-no-history) ──
// The school's words above ran with no define (false). Fresh copies of both
// modules with the personnel define on: a phone alert and an .ics note for an
// updated call say Updated; a cancel keeps its note; the school's stay as they were.
{
  const school = await import('./ics.ts');
  const desc = (m: typeof school, e: object) => m.icsDescription({ id: 'x', date: '2026-12-20', ensembleIds: [], ...e } as never, { ensembleName: () => undefined });
  check(desc(school, { changeNote: 'Was Johns Creek' }).includes('Changed: Was Johns Creek'), 'school .ics notes keep the change note');
  check(['Changed: now 1:10 PM', 'Cancelled: snow', 'Changed'].every(n => desc(school, { changeNote: n }).endsWith(`⚠ ${n}`)), 'a note that says Changed or Cancelled itself is not told so twice');
  const FRESH = '?personnel'; // a fresh module copy, read with the define on
  (globalThis as { __ORG_PERSONNEL__?: boolean }).__ORG_PERSONNEL__ = true;
  const ics = await import(`./ics.ts${FRESH}`) as typeof school;
  const push = await import(`./pushAlerts.ts${FRESH}`) as typeof import('./pushAlerts.ts');
  delete (globalThis as { __ORG_PERSONNEL__?: boolean }).__ORG_PERSONNEL__;
  const up = desc(ics, { changeNote: 'Was Johns Creek, now Roswell' });
  check(up.includes('Updated') && !up.includes('Johns Creek'), `a personnel .ics note says Updated only (${up})`);
  check(desc(ics, { status: 'Cancelled', changeNote: 'Hall flooded' }).includes('Cancelled: Hall flooded'), 'a personnel .ics cancel keeps its note');
  const p = push.buildPushPayload({ id: 'e1', date: '2026-12-20', changeNote: 'Was Johns Creek, now Roswell' } as never, {}, 'en', 'https://x.org/');
  check(p.body.endsWith(': Updated') && !p.body.includes('Johns Creek'), `a personnel phone alert says Updated only (${p.body})`);
  const off = push.buildPushPayload({ id: 'e1', date: '2026-12-20', status: 'Cancelled', changeNote: 'Hall flooded' } as never, {}, 'en', 'https://x.org/');
  check(off.body.endsWith(': Hall flooded'), `a personnel cancel alert keeps its note (${off.body})`);
}

if (failures > 0) {
  console.error(`push self-check FAILED (${failures})`);
  process.exit(1);
}
console.log('push self-check: ok');
