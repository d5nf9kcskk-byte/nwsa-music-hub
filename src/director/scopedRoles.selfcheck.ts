// The two scoped AISO roles (#aiso-roles): who is limited, and to what.
import { scopedTabs, scopedTab, seesPayroll, scopedLoginRole, panelName } from './scopedRoles';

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
eq(panelName({ roles: ['librarian'] }), 'Librarian Panel', 'librarian badge');
eq(panelName({ roles: ['personnel'] }), 'Personnel Panel', 'personnel badge');
eq(panelName({ roles: ['director', 'librarian'] }), 'Admin Panel', 'admin badge');
eq(panelName(null), 'Admin Panel', 'not loaded yet');
console.log('scopedRoles: ok');
