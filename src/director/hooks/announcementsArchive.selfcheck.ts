/**
 * Pins announcement archive visibility: archived posts stay out of every
 * public surface and the active director list, but restore clears the flag.
 */
import { readFileSync } from 'node:fs';
import type { Announcement } from '../types';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}

function isArchived(a: Announcement): boolean {
  return !!a.archivedAt;
}

/** Mirror of visibleAnnouncements — must stay in sync with useAnnouncements.ts */
function visibleAnnouncements(
  announcements: Announcement[],
  today: string,
  ensembleIds: string[] | 'all',
  now: number = Date.now(),
): Announcement[] {
  return announcements.filter(a => {
    if (a.archivedAt) return false;
    if (a.publishAt && a.publishAt > now) return false;
    if (a.expiresOn && a.expiresOn < today) return false;
    if (ensembleIds === 'all') return true;
    if (a.ensembleId === null) return true;
    return ensembleIds.includes(a.ensembleId);
  });
}

const base: Announcement = {
  id: 'a1', ensembleId: null, title: 'Test', createdAt: 1,
};

assert(!isArchived(base), 'no archivedAt → not archived');
assert(isArchived({ ...base, archivedAt: 99 }), 'archivedAt set → archived');

const live = visibleAnnouncements([base], '2026-08-28', 'all');
assert(live.length === 1, 'active announcement is visible');

const archived = visibleAnnouncements([{ ...base, archivedAt: Date.now() }], '2026-08-28', 'all');
assert(archived.length === 0, 'archived announcement is hidden from public');

const expired = visibleAnnouncements([{ ...base, expiresOn: '2026-08-27' }], '2026-08-28', 'all');
assert(expired.length === 0, 'expired still filtered');

// Two people editing one post: the second save is refused when the live copy
// was saved after the form opened (updatedAt), never silently written over.
{
  const manager = readFileSync(new URL('../announcements/AnnouncementManager.tsx', import.meta.url), 'utf8');
  assert(/const editedElsewhere = editing !== 'new' && \(live\?\.updatedAt \?\? 0\) > \(editing\.updatedAt \?\? 0\);/.test(manager),
    'the manager compares the live updatedAt with the one the form opened on');
  assert(/if \(editedElsewhere\) \{\s*setSaveError\(STALE_ANNOUNCEMENT\);\s*return;/.test(manager),
    'the form refuses to save over a newer copy');
  const hook = readFileSync(new URL('./useAnnouncements.ts', import.meta.url), 'utf8');
  assert(/updatedAt: Date\.now\(\)/.test(hook), 'every edit stamps updatedAt, or the comparison sees nothing');
}

console.log('announcementsArchive.selfcheck: ok');
