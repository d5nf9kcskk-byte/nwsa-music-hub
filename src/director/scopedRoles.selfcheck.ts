// The two scoped AISO roles (#aiso-roles): who is limited, and to what.
import { scopedTabs, scopedTab, seesPayroll, scopedLoginRole, panelName, scopedRoleLabels } from './scopedRoles';

const eq = (a: unknown, b: unknown, m: string) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)}`);
};
eq(scopedTabs({ roles: ['director'] }), null, 'admin unlimited');
eq(scopedTabs({}), null, 'legacy no-role doc is an admin');
eq(scopedTabs({ roles: ['owner', 'librarian'] }), null, 'owner unlimited');
eq(scopedTabs({ roles: ['member'] }), null, 'a player is not a scoped staff role');
eq(scopedTabs({ roles: ['librarian'] }), ['repertoire'], 'librarian');
eq(scopedTabs({ roles: ['personnel', 'librarian'] }), ['personnel', 'roll', 'whosOut', 'repertoire'], 'both');
eq(scopedTab({ roles: ['librarian'] }, 'personnel'), 'repertoire', 'route gated');
eq(scopedTab({ roles: ['librarian'] }, 'directors'), 'repertoire', 'admins screen gated');
eq(scopedTab({ roles: ['personnel'] }, 'roll'), 'roll', 'allowed route kept');
eq(scopedTab({ roles: ['director'] }, 'directors'), 'directors', 'admin route untouched');
eq(seesPayroll({ roles: ['librarian'] }), false, 'librarian sees no pay');
eq(seesPayroll({ roles: ['personnel'] }), true, 'personnel sees pay');
eq(seesPayroll({ roles: ['director'] }), true, 'admin sees pay');
eq(scopedLoginRole({ roles: ['librarian'] }), 'librarian', 'login claim');
eq(scopedLoginRole({ roles: ['director', 'librarian'] }), null, 'admin claims its own');
eq(panelName({ roles: ['librarian'] }), 'Office · Librarian', 'librarian badge');
eq(panelName({ roles: ['personnel'] }), 'Office · Personnel', 'personnel badge');
eq(panelName({ roles: ['director', 'librarian'] }), 'Office', 'admin badge');
eq(panelName(null), 'Office', 'not loaded yet');
// The Admins list: no empty slot where a scoped role has no school word, and
// an Admin's scoped levels are not repeated beside it.
eq(scopedRoleLabels({ roles: ['director', 'librarian'] }, 'Admin · '), 'Admin', 'admin label, scoped folded in');
eq(scopedRoleLabels({ roles: ['librarian'] }, ''), 'Librarian', 'librarian label');
eq(scopedRoleLabels({ roles: ['personnel', 'librarian'] }, ' · '), 'Personnel · Librarian', 'both scoped');
console.log('scopedRoles: ok');
