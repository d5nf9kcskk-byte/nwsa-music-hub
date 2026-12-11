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
import { ASSISTANT_CAPABILITY_LABEL, STAFF_ROLE_LABEL } from './types';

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

console.log('directorRoles.selfcheck.ts: ok');
