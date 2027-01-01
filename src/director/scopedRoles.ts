/**
 * The scoped staff roles for personnel orgs (#aiso-roles, W3r; Grant,
 * 2026-11-23): "lower level just to deal with specific areas should be
 * Personnel and Librarian". Admin (stored as 'director') keeps everything.
 *
 *   • personnel: the paid roster, contacts, contracts, pay and service roll.
 *   • librarian: the Repertoire screen only: piece cards, which pieces are on
 *                each concert, and reading the posted parts. The part files
 *                are uploaded by the ingest, and who plays a part is set by an
 *                Owner or Admin. No pay, no contacts, no roster.
 *   • executive: the Executive Director (#executive-view; Grant, 2027-01-01).
 *                Sees what Personnel sees of the roster, contracts and pay, and
 *                all of the music, and changes NOTHING. The rules and the
 *                functions refuse every write; the screens only leave out what
 *                would be refused. Ask `editsPayroll` before showing a control
 *                that changes something; `seesPayroll` is only for reading.
 *
 * Stored as plain strings in `roles` on directors/{email}. Kept OUT of
 * StaffRole / STAFF_ROLE_LABEL (types.ts) on purpose: those load in the
 * school's bundle and Cloud Functions, which must not change. Every caller
 * reaches this module only through an `__ORG_PERSONNEL__` ternary, so the
 * school build drops it. The rules side is AISO's own generated files
 * (scripts/gate-rules.mjs); the school's rules know none of them, so an
 * entry holding one gets nothing there.
 */
import type { DirTab } from './types-nav';

export type ScopedRole = 'personnel' | 'librarian' | 'executive';
export const SCOPED_ROLES: readonly ScopedRole[] = ['personnel', 'librarian', 'executive'];

export const SCOPED_ROLE_LABEL: Record<ScopedRole, string> = {
  personnel: 'Personnel',
  librarian: 'Librarian',
  executive: 'Executive Director',
};

/** What the Admins screen says beside each level. The Personnel line names
 *  what it cannot do, so the Owner can see why the personnel manager is an
 *  Admin (Grant's call, Dec 2026). */
export const SCOPED_ROLE_HINT: Record<ScopedRole, string> = {
  personnel: ' Personnel: roster, contacts, contracts, pay and roll. Cannot read players’ messages or requests, invite players to sign in, or link the sheet.',
  // Add a part (#reader-addon) is a Librarian's only while the reader add-on is on.
  librarian: ' Librarian: the Repertoire screen only (piece cards, which pieces are on each concert, and reading the posted parts). Adds new parts with their rights where the reader add-on is on; and says who plays each part of a concert from the parts reader (Assign). Cannot replace a posted part. No pay, no contact details.',
  executive: ' Executive Director: looks only. Sees the roster, contacts, contracts, pay, who is out and all of the music, and can change none of it. Cannot read players’ messages, requests or marks, or export the 1099 file. Held by itself.',
};

/** The screens each role opens. The first one is where they land. */
const TABS: Record<ScopedRole, DirTab[]> = {
  personnel: ['personnel', 'roll', 'whosOut'],
  librarian: ['repertoire'],
  executive: ['personnel', 'whosOut', 'repertoire'],
};

type RoleDoc = { role?: string; roles?: readonly string[] } | null | undefined;

const isAdmin = (d: RoleDoc) => {
  const r = d?.roles?.length ? d.roles : [d?.role ?? 'director'];
  return r.includes('owner') || r.includes('director');
};

export function scopedRolesOf(d: RoleDoc): ScopedRole[] {
  const r = d?.roles?.length ? d.roles : [d?.role];
  return SCOPED_ROLES.filter(x => r.includes(x));
}

/** The tabs this person may open, or null when they are not limited
 *  (Owner, Admin, nobody signed in yet, or no scoped role at all). */
export function scopedTabs(d: RoleDoc): DirTab[] | null {
  if (!d || isAdmin(d)) return null;
  const rs = scopedRolesOf(d);
  return rs.length ? [...new Set(rs.flatMap(r => TABS[r]))] : null;
}

/** The tab to show: the asked one when allowed, else the first allowed. */
export function scopedTab(d: RoleDoc, asked: DirTab): DirTab {
  const tabs = scopedTabs(d);
  return !tabs || tabs.includes(asked) ? asked : tabs[0];
}

/** May this person read the paid roster (usePersonnelGate)? */
export function seesPayroll(d: RoleDoc): boolean {
  return editsPayroll(d) || (!!d && scopedRolesOf(d).includes('executive'));
}

/** The Executive Director and nothing else: sees, changes nothing (the rules' `roles != ['executive']`). */
export function looksOnly(d: RoleDoc): boolean {
  return !!d && !isAdmin(d) && scopedRolesOf(d).join() === 'executive';
}

/** May this person CHANGE the paid roster, contracts, pay or roll (the rules'
 *  isPayroll())? Seeing it is `seesPayroll`: the Executive Director only looks. */
export function editsPayroll(d: RoleDoc): boolean {
  return !!d && (isAdmin(d) || scopedRolesOf(d).includes('personnel'));
}

/** May choose who plays each part from the parts reader (#office-assign): the levels that change the paid roster, and the Librarian
 *  (the conductor's level), whom AISO's rules let change a concert's partHolders and nothing else of it. */
export function assignsParts(d: RoleDoc): boolean {
  return editsPayroll(d) || (!!d && scopedRolesOf(d).includes('librarian'));
}

/** Owner or Admin: the level firestore.rules calls isStaff(). Only it may
 *  invite players, take a sign-in away, or link the personnel sheet; the
 *  rules refuse a Personnel entry all three, so the Personnel screen does not
 *  offer them to it (or listen for what it cannot read). */
export function runsTheOffice(d: RoleDoc): boolean {
  return !!d && isAdmin(d);
}

/** The Owner alone reads which copy of each part a player's device was handed
 *  (#reader-fetch-table): the privacy page's own words, and the rules'. */
export function readsPartFetches(d: RoleDoc): boolean {
  return isHubOwner(d);
}

/** The Hub's Owner. Also the only office account that removes a player's
 *  sign-in once it is in use (the rules' directors delete, AISO). */
export function isHubOwner(d: RoleDoc): boolean {
  return !!d && (d.roles?.length ? d.roles : [d.role]).includes('owner');
}

/** Owner, Admin or Librarian: who writes a part's Orchestra layer, on any
 *  part (Grant, 2026-12-14: "Librarian and other admin roles should
 *  absolutely be able to edit public layers"). The Hub's data has no
 *  conductor mark on a sign-in: the conductor writes from one of these.
 *  (#reader-layers; the rules' layerWriter decides, this only offers it). */
export function writesOrchestraLayer(d: RoleDoc): boolean {
  return !!d && (isAdmin(d) || scopedRolesOf(d).includes('librarian'));
}

/** The role a sign-in receipt claims: firestore rules check it against the
 *  entry, so a Personnel-only entry must not claim 'director'. */
export function scopedLoginRole(d: RoleDoc): ScopedRole | null {
  return d && !isAdmin(d) ? scopedRolesOf(d)[0] ?? null : null;
}

/** "Personnel · Librarian" for the Admins list. `base` is the school's own
 *  role words, which leave a blank where a scoped role sits; an Admin or the
 *  Owner already holds both scoped levels, so only their own word shows. */
export function scopedRoleLabels(d: RoleDoc, base: string): string {
  const scoped = d && isAdmin(d) ? [] : scopedRolesOf(d).map(r => SCOPED_ROLE_LABEL[r]);
  return [...base.split(' · '), ...scoped].filter(Boolean).join(' · ');
}

/** The panel badge: "Office" for an Admin and anyone not limited to a
 *  scoped role, else "Office · Librarian" and the like. The staff side is the
 *  Office, the word the player page uses for it too. */
export function panelName(d: RoleDoc): string {
  const rs = d && !isAdmin(d) ? scopedRolesOf(d) : [];
  return ['Office', ...rs.map(r => SCOPED_ROLE_LABEL[r])].join(' · ');
}
