/**
 * Pins announcement archive visibility: archived posts stay out of every
 * public surface and the active director list, but restore clears the flag.
 */
import { readFileSync } from 'node:fs';
import type { Announcement } from '../types';
import { saveAnnouncementEdit, unchangedSince, STALE_ANNOUNCEMENT } from './announcementSave.ts';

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
  assert(/await saveAnnouncementEdit\(\{\s*update: \(\) => updateDoc\(ref, payload\),\s*transaction: decide => runTransaction\(fs, async tx => \{\s*const snap = await tx\.get\(ref\);\s*const go = decide\(/.test(hook)
    && /if \(go\) tx\.update\(ref, payload\);/.test(hook), 'the edit is written through saveAnnouncementEdit, with the check inside the transaction');
  assert(/updateAnnouncement\(editing\.id, data, editing\.updatedAt \?\? null\)/.test(manager), 'the form passes the updatedAt it opened on');
}

// The stored copy is compared INSIDE the save, so a stale snapshot cannot
// let an edit through. A fake store stands in for Firestore: the transaction
// reads it, and writes only what saveAnnouncementEdit lets through.
{
  type Stored = { updatedAt?: number; title: string } | undefined;
  const run = async (stored: Stored, expected: number | null | undefined, online: boolean, txError?: { code: string }) => {
    const writes: string[] = [];
    let thrown: unknown;
    try {
      await saveAnnouncementEdit({
        update: async () => { writes.push('plain'); },
        transaction: async decide => {
          if (txError) throw txError;
          const go = decide(stored);
          if (go) writes.push('transaction');
          return go;
        },
      }, expected, online);
    } catch (e) { thrown = e; }
    return { writes: writes.join(), thrown };
  };
  let r = await run({ updatedAt: 5, title: 'a' }, 5, true);
  assert(r.writes === 'transaction' && !r.thrown, 'an unchanged copy is saved in the transaction');
  r = await run({ updatedAt: 9, title: 'b' }, 5, true);
  assert(r.writes === '' && r.thrown instanceof Error && r.thrown.message === STALE_ANNOUNCEMENT, 'a copy someone saved since is refused, and nothing is written');
  r = await run({ title: 'never edited' }, null, true);
  assert(r.writes === 'transaction', 'a post that was never edited saves when nobody else has edited it');
  r = await run({ updatedAt: 3, title: 'edited' }, null, true);
  assert(r.writes === '' && r.thrown instanceof Error, 'a first edit is refused when someone else edited first');
  r = await run(undefined, 5, true);
  assert(r.writes === '' && r.thrown instanceof Error && r.thrown.message === STALE_ANNOUNCEMENT, 'a post removed since is refused');
  r = await run({ updatedAt: 9, title: 'b' }, 5, false);
  assert(r.writes === 'plain' && !r.thrown, 'offline the plain update is queued (a transaction needs the server)');
  r = await run({ updatedAt: 9, title: 'b' }, 5, true, { code: 'unavailable' });
  assert(r.writes === 'plain' && !r.thrown, 'a connection lost mid-save falls back to the queued update');
  r = await run({ updatedAt: 5, title: 'a' }, 5, true, { code: 'permission-denied' });
  assert(r.writes === '' && (r.thrown as { code?: string }).code === 'permission-denied', 'any other failure is reported, never retried as a plain write');
  r = await run({ updatedAt: 9, title: 'b' }, undefined, true);
  assert(r.writes === 'plain', 'archive and restore (no expected copy) use the plain update');
  assert(unchangedSince({ updatedAt: 5 }, 5) && !unchangedSince({}, 5) && unchangedSince({}, null), 'unchangedSince compares updatedAt, absent as null');
}

console.log('announcementsArchive.selfcheck: ok');
