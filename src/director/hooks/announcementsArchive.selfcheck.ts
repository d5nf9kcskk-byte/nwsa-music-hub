/**
 * Pins announcement archive visibility: archived posts stay out of every
 * public surface and the active director list, but restore clears the flag.
 */
import { readFileSync } from 'node:fs';
import type { Announcement } from '../types';
import { isExpired } from '../../shared/whenPick.ts';
import { saveAnnouncementEdit, unchangedSince, checksWithServer, STALE_ANNOUNCEMENT, CHECK_FAILED, CHECK_MS } from './announcementSave.ts';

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
    if (isExpired(a, today, now)) return false;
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
assert(visibleAnnouncements([{ ...base, expiresOn: '2026-08-28' }], '2026-08-28', 'all').length === 1, 'an older expiresOn still shows ON its date');
// Take down at an exact moment (#send-later): up until it, gone from it on.
assert(visibleAnnouncements([{ ...base, expiresAt: 5000 }], '2026-08-28', 'all', 4999).length === 1, 'shown before its take-down time');
assert(visibleAnnouncements([{ ...base, expiresAt: 5000 }], '2026-08-28', 'all', 5000).length === 0, 'gone at its take-down time');
// The mirror above must say what the real one says.
const realVisible = readFileSync(new URL('./useAnnouncements.ts', import.meta.url), 'utf8');
assert(/if \(isExpired\(a, today, now\)\) return false;/.test(realVisible), 'visibleAnnouncements takes a post down through isExpired');
for (const f of ['../readAloudBoard.ts', '../announcements/urgentRelay.ts']) {
  assert(readFileSync(new URL(f, import.meta.url), 'utf8').includes('isExpired(a, '), `${f} reads take-down through isExpired`);
}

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
  // `delayMs` holds the transaction's answer back, as a dead network does.
  const run = async (stored: Stored, expected: number | null | undefined, online: boolean, txError?: { code: string }, delayMs = 0, checkMs = 200) => {
    const writes: string[] = [];
    let thrown: unknown;
    const started = Date.now();
    try {
      await saveAnnouncementEdit({
        update: async () => { writes.push('plain'); },
        transaction: async decide => {
          if (delayMs) await new Promise(res => setTimeout(res, delayMs));
          if (txError) throw txError;
          const go = decide(stored);
          if (go) writes.push('transaction');
          return go;
        },
      }, expected, online, checkMs);
    } catch (e) { thrown = e; }
    const settledMs = Date.now() - started;
    if (delayMs) await new Promise(res => setTimeout(res, delayMs + 20)); // let a late transaction finish
    return { writes: writes.join(), thrown, settledMs };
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
  const checkFailed = (x: { thrown: unknown }) => x.thrown instanceof Error && x.thrown.message === CHECK_FAILED;
  r = await run({ updatedAt: 9, title: 'b' }, 5, true, { code: 'unavailable' });
  assert(r.writes === '' && checkFailed(r), 'online, a connection lost mid-save is refused, never followed by the plain update');
  r = await run({ updatedAt: 5, title: 'a' }, 5, true, { code: 'permission-denied' });
  assert(r.writes === '' && checkFailed(r), 'online, any other failure is refused the same way');
  // A dead network: runTransaction has no limit of its own. The check gives
  // up at checkMs and refuses; the late transaction may still write, and the
  // plain update never follows it.
  r = await run({ updatedAt: 5, title: 'a' }, 5, true, undefined, 600, 150);
  assert(checkFailed(r) && r.settledMs >= 140 && r.settledMs < 500, `a check that never answers is refused at its limit (${r.settledMs} ms)`);
  assert(r.writes === 'transaction', 'the late transaction is the only write; no plain update follows it');
  r = await run({ updatedAt: 5, title: 'a' }, 5, true, undefined, 50, 150);
  assert(!r.thrown && r.writes === 'transaction', 'a slow check that answers in time saves');
  assert(CHECK_MS === 10_000 && checksWithServer(5, true) && checksWithServer(null, true)
    && !checksWithServer(5, false) && !checksWithServer(undefined, true), 'an edit is checked (10 s limit) only online and only with an opened copy');
  // The form waits past the check's limit for a checked edit, so the check
  // always settles first: a refusal stays in the open form and a checked
  // edit is never reported as queued.
  const managerSrc = readFileSync(new URL('../announcements/AnnouncementManager.tsx', import.meta.url), 'utf8');
  assert(/const checked = !!announcement && !shouldProposeWrites\(\)\s*&& checksWithServer\(announcement\.updatedAt \?\? null, deviceOnline\(\)\);\s*if \(await whenQueued\(save, checked \? CHECK_MS \+ 2500 : undefined\) === 'queued'\)/.test(managerSrc),
    'the form waits for a checked edit longer than the check can take');
  const hookSrc = readFileSync(new URL('./useAnnouncements.ts', import.meta.url), 'utf8');
  assert(/\}, expectUpdatedAt, deviceOnline\(\)\);/.test(hookSrc), 'the hook and the form read the connection the same way');
  r = await run({ updatedAt: 9, title: 'b' }, undefined, true);
  assert(r.writes === 'plain', 'archive and restore (no expected copy) use the plain update');
  assert(unchangedSince({ updatedAt: 5 }, 5) && !unchangedSince({}, 5) && unchangedSince({}, null), 'unchangedSince compares updatedAt, absent as null');
}

console.log('announcementsArchive.selfcheck: ok');
