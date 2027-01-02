/**
 * Links that land a player on a section of their own page (#player-links,
 * personnel builds). Grant, 2026-12-20: a Repertoire link in an announcement
 * opened a page meant for the office; players need to land on their own My
 * parts, contract and pay, rehearsals.
 *
 * The address is `/director#<section id>`; the ids are MemberApp's menu ids
 * (and `m-piece-<id>`, pieceRowId in member/playerPage.ts; `m-ann-<id>`, the
 * post a phone alert opens, functions/src/announcementPush.ts). MemberApp reads
 * the hash once its page has drawn, scrolls there, and drops the hash.
 * MembersGate sends a player who opens /repertoire or /piece/<id> to the
 * same place (`playerLinkFor`), so links posted before this work too.
 *
 * Zero imports: the LinkPicker reads it behind `__ORG_PERSONNEL__`, so the
 * school's bundle drops it.
 */
export const PLAYER_PAGE = '/director';

/** The player page's sections an office post can link to, in page order. */
export const PLAYER_LINKS: readonly { id: string; label: string; sub: string }[] = [
  { id: 'm-next', label: 'Next rehearsal', sub: 'Their next rehearsal: times, place, music' },
  { id: 'm-calls', label: 'Coming up', sub: 'Every call coming up' },
  { id: 'm-parts', label: 'My parts', sub: 'Their parts for each concert' },
  { id: 'm-office', label: 'Messages', sub: 'Their thread with the office' },
  { id: 'm-requests', label: 'Requests', sub: 'Sick notices, sheet music and app issues' },
  { id: 'm-pay', label: 'Contract and pay', sub: 'Their contract and payments' },
  { id: 'm-profile', label: 'My profile', sub: 'Their email, phone, mailing address and how they are paid' },
  { id: 'm-help', label: 'Help', sub: 'Help with the Hub' },
];

export const playerLink = (id: string) => `${PLAYER_PAGE}#${id}`;

/** A section id a player-page hash may name: a menu id or a piece row. */
export function playerHashTarget(hash: string): string | null {
  const id = hash.replace(/^#/, '');
  return /^m-[A-Za-z0-9_-]{1,120}$/.test(id) ? id : null;
}

/** Where a player who opens this public address belongs instead, or null to stay. */
export function playerLinkFor(pathname: string): string | null {
  if (/^\/repertoire\/?$/.test(pathname)) return playerLink('m-parts');
  const piece = /^\/piece\/([A-Za-z0-9_-]{1,120})\/?$/.exec(pathname);
  return piece ? playerLink(`m-piece-${piece[1]}`) : null;
}
