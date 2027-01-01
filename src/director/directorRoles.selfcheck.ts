import {
  assistantCapabilities,
  assistantHasCapability,
  directorRoles,
  hasDirectorRole,
  isStaffMember,
  primaryDirectorRole,
  directorRoleLabels,
  type DirectorRoleFields,
} from './directorRoles';
import { readFileSync } from 'node:fs';
import { clipLogText, LOG_DETAIL_MAX, LOG_NAME_MAX } from './logText';
import { ASSISTANT_CAPABILITY_LABEL, STAFF_ROLE_LABEL } from './types';
import { runsTheOffice, scopedTabs, SCOPED_ROLE_HINT } from './scopedRoles';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// Legacy single role
assert(JSON.stringify(directorRoles({ role: 'teacher' })) === '["teacher"]', 'legacy teacher');
assert(hasDirectorRole({ role: 'teacher' }, 'teacher'), 'legacy has teacher');
assert(!isStaffMember({ role: 'teacher' }), 'teacher alone not staff');

// Legacy no role → director
assert(JSON.stringify(directorRoles({})) === '["director"]', 'empty → director');
assert(isStaffMember({}), 'empty is staff');

// Multi-role array
assert(
  JSON.stringify(directorRoles({ roles: ['director', 'teacher'] })) === '["director","teacher"]',
  'roles array',
);
assert(hasDirectorRole({ roles: ['director', 'teacher'] }, 'teacher'), 'multi has teacher');
assert(isStaffMember({ roles: ['director', 'teacher'] }), 'director+teacher is staff');
assert(primaryDirectorRole({ roles: ['teacher', 'director'] }) === 'director', 'primary = highest');
assert(
  directorRoleLabels({ roles: ['director', 'teacher'] }) === 'Director · Applied Teacher',
  'labels',
);

// roles[] wins over stale legacy role field
assert(
  primaryDirectorRole({ role: 'teacher', roles: ['director'] }) === 'director',
  'roles[] overrides role',
);

assert(hasDirectorRole({ roles: ['classroom'] }, 'classroom'), 'classroom role');
assert(!isStaffMember({ roles: ['classroom'] }), 'classroom alone not staff');
assert(STAFF_ROLE_LABEL.classroom === 'Classroom Teacher', 'classroom label');
assert(STAFF_ROLE_LABEL.assistant === 'Student Assistant', 'assistant label');

// Student Assistant optional capabilities
assert(assistantCapabilities({}).length === 0, 'no caps → empty');
assert(assistantCapabilities({ assistantCapabilities: ['schedule', 'signups'] }).join() === 'schedule,signups', 'caps list');
assert(assistantHasCapability({ assistantCapabilities: ['repertoire'] }, 'repertoire'), 'has repertoire');
assert(!assistantHasCapability({ assistantCapabilities: ['schedule'] }, 'signups'), 'missing signup');
assert(
  assistantCapabilities({ assistantCapabilities: ['schedule', 'bogus' as 'schedule'] }).join() === 'schedule',
  'unknown caps dropped',
);
assert(ASSISTANT_CAPABILITY_LABEL.schedule === 'Rehearsals & concerts', 'schedule label');

// AISO's Personnel level is honest about what it cannot do (#aiso-roles, Dec
// 2026; Grant: the personnel manager is an Admin). The rules give Personnel
// the paid roster and nothing that is Owner/Admin only: player sign-ins, the
// sheet link, Messages and Requests. So no screen offers it those, no hook
// listens for them, and the Admins screen says so. (Alerts on this
// device, #office-push, ask runsTheOffice too: pushAlerts.selfcheck.ts.)
assert(runsTheOffice({ roles: ['owner'] }) && runsTheOffice({ roles: ['director'] }) && runsTheOffice({}), 'Owner, Admin and a legacy entry run the office');
assert(runsTheOffice({ roles: ['director', 'personnel'] }), 'Admin plus Personnel is an Admin');
assert(!runsTheOffice({ roles: ['personnel'] }) && !runsTheOffice({ roles: ['librarian'] }), 'the scoped levels do not');
assert(!runsTheOffice({ roles: ['member'] }) && !runsTheOffice(null), 'a player, or nobody yet, does not');
assert(/messages or requests/.test(SCOPED_ROLE_HINT.personnel) && /invite/.test(SCOPED_ROLE_HINT.personnel) && /sheet/.test(SCOPED_ROLE_HINT.personnel),
  'the Admins screen says what Personnel cannot do');
assert(!(scopedTabs({ roles: ['personnel'] }) ?? []).some(t => t === 'messages' || t === 'requests'), 'Personnel opens no Messages or Requests');

const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const aiso = src('../../firestore.aiso.rules');
const block = (m: string) => aiso.slice(aiso.indexOf(m), aiso.indexOf('\n    }', aiso.indexOf(m)));
for (const m of ['match /sheetLinks/{linkId} {', 'match /threads/{pid} {', 'match /memberRequests/{doc} {']) {
  assert(block(m).includes('isStaff()') && !block(m).includes('isPayroll()') && !block(m).includes('isPersonnelRole()'),
    `${m} is still Owner/Admin only; if it is ever widened to Personnel, show the screen again`);
}
const pm = src('./personnel/PersonnelManager.tsx');
assert(/concert && office && \(\s*<SheetLink/.test(pm), 'Link the personnel sheet: Owner and Admin only');
assert(pm.includes('inviteNames={office ?') && pm.includes('againNames={office ?') && pm.includes('notInvited={office ? notInvited : []}') && pm.includes('showChoices(Boolean(concert), office)'), 'Invite N, its "not invited" line, and the View menu\'s sign-in choices with the invite number: Owner and Admin only');
assert(pm.includes('office={office}') && src('./personnel/PlayerCard.tsx').includes('{!props.office ? <p className="pc-note">An Admin invites'), 'the card\'s sign-in block: Owner and Admin only');
assert(/const me = useCurrentDirector\(\);\s*const office = runsTheOffice\(me\);[\s\S]*?gate === 'open' && office/.test(src('./hooks/useMemberEntries.ts')), 'the player sign-in list is not asked for by Personnel');
// #reader-layers (Grant, 2026-12-14): a sign-in in use is the Owner's alone to remove; the card says so and offers no button.
assert(/const owner = isHubOwner\(me\);/.test(src('./hooks/useMemberEntries.ts')) && src('./hooks/useMemberEntries.ts').includes('Only the Owner can remove a sign-in that is in use. Nothing was removed.')
  && pm.includes('owner={isHubOwner(me)}') && src('./personnel/PlayerCard.tsx').includes('Only the Owner can remove or replace a sign-in that is in use.'),
  'a sign-in in use: only the Owner is offered Remove or Replace, and the hook refuses anyone else before the rules do');
assert(/!db \|\| gate !== 'open' \|\| !office\) return;\s*return watchCollection\(collection\(db, 'sheetLinks'\)/.test(src('./hooks/useConcertPersonnel.ts')), 'the sheet registry is not listened to by Personnel');

// A personnel org's players and scoped staff have entries too, and none of
// them may write announcements (isStaff() in firestore.rules). The urgent
// banner's "Edit" link asks isStaffMember, never "has an entry" (INFO-13).
for (const roles of [['member'], ['personnel'], ['librarian']]) {
  assert(!isStaffMember({ roles: roles as unknown as DirectorRoleFields['roles'] }), `${roles} is not staff`);
}
{
  const alerts = readFileSync(new URL('../public/components/GlobalAlerts.tsx', import.meta.url), 'utf8');
  assert(/setIsStaff\(__ORG_PERSONNEL__ \? snap\.exists\(\) && isStaffMember\(snap\.data\(\)\)/.test(alerts),
    'GlobalAlerts: a personnel build shows "Edit" only to Owner/Director, never to a player entry');
}

// Sign-in receipts and activity entries are clipped by their writers to the
// rules' bounds, so a long event title or display name is logged shortened
// and never refused (the name and detail bounds in firestore.rules).
{
  assert(clipLogText('abc', 5) === 'abc', 'short text is kept whole');
  assert(clipLogText('x'.repeat(501), LOG_DETAIL_MAX) === 'x'.repeat(500), 'a long detail is cut to 500');
  assert(clipLogText('y'.repeat(301), LOG_NAME_MAX).length === 300, 'a long name is cut to 300');
  const emoji = 'a' + '\u{1F3BB}'.repeat(300);
  const cut = clipLogText(emoji, LOG_NAME_MAX);
  assert(cut.length <= LOG_NAME_MAX && !/[\uD800-\uDBFF]$/.test(cut), 'never ends on half a character');
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const bound = (k: string, n: number) => `(!('${k}' in request.resource.data) || (request.resource.data.${k} is string && request.resource.data.${k}.size() <= ${n}))`;
  assert(rules.split(bound('name', LOG_NAME_MAX)).length - 1 === 2, 'rules bound the name at LOG_NAME_MAX, on both logs');
  assert(rules.split(bound('detail', LOG_DETAIL_MAX)).length - 1 === 1, 'rules bound the detail at LOG_DETAIL_MAX');
  const activity = src('./hooks/useActivityLog.ts');
  assert(activity.includes('name: clipLogText(name, LOG_NAME_MAX)'), 'recordActivity clips the name');
  assert(activity.includes('detail: clipLogText(detail, LOG_DETAIL_MAX)'), 'recordActivity clips the detail');
  assert(src('./hooks/useLoginEvents.ts').includes('name: clipLogText(entry.name, LOG_NAME_MAX)'), 'recordLogin clips the name');
}

console.log('directorRoles.selfcheck.ts: ok');
