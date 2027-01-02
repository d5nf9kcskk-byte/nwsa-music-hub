/**
 * Pins the drafts store (#drafts): a draft is kept per person, newest first,
 * one key per draft, a corrupt value is skipped rather than thrown, and the
 * two screens that write drafts keep them until the post or message is sent.
 * Run: node src/director/drafts.selfcheck.ts
 */
import { readFileSync } from 'node:fs';

function assert(ok: unknown, msg: string): void {
  if (!ok) { console.error(`drafts.selfcheck FAILED: ${msg}`); process.exit(1); }
}

const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  get length() { return mem.size; },
  key: (i: number) => [...mem.keys()][i] ?? null,
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
};

const { listDrafts, getDraft, putDraft, dropDraft, newDraftId, draftPreview } = await import('./drafts.ts');

putDraft('announcement', 'Grant@Example.org', 'a', { t: 'first' }, 1000);
putDraft('announcement', 'grant@example.org', 'b', { t: 'second' }, 2000);
putDraft('announcement', 'other@example.org', 'c', { t: 'theirs' }, 3000);
putDraft('broadcast', 'grant@example.org', 'd', { t: 'message' }, 4000);

const mine = listDrafts<{ t: string }>('announcement', 'grant@example.org');
assert(mine.length === 2 && mine[0].id === 'b' && mine[1].id === 'a', 'newest first, one person, one kind, address case ignored');
assert(listDrafts('announcement', 'other@example.org').length === 1, 'another person sees only their own');
assert(listDrafts('announcement', undefined).length === 0, 'no address, no drafts');
assert(getDraft<{ t: string }>('broadcast', 'grant@example.org', 'd')?.data.t === 'message', 'getDraft finds one by id');

putDraft('announcement', 'grant@example.org', 'a', { t: 'first, longer' }, 5000);
assert(listDrafts<{ t: string }>('announcement', 'grant@example.org')[0].data.t === 'first, longer', 'saving again replaces that draft and moves it to the top');
assert(listDrafts('announcement', 'grant@example.org').length === 2, 'one key per draft, never a second copy');

mem.set('hub.draft.announcement.grant@example.org.broken', '{not json');
assert(listDrafts('announcement', 'grant@example.org').length === 2, 'a corrupt draft is skipped, not thrown');

dropDraft('announcement', 'grant@example.org', 'a');
assert(!getDraft('announcement', 'grant@example.org', 'a'), 'dropDraft removes it');
assert(/^[a-z0-9]+$/.test(newDraftId()) && newDraftId() !== newDraftId(), 'new ids are key-safe and differ');
assert(draftPreview('  hi  ') === 'hi' && draftPreview('x'.repeat(200)).length === 161, 'preview trims and cuts');
assert(draftPreview('From now on everything else will be posted', 35) === 'From now on everything else will be…' && draftPreview('From now on', 8) === 'From now…' && draftPreview('From now on', 9) === 'From now…',
  'a preview ends on a whole word');

// The two screens: the form saves as it is typed, Post and Delete remove the
// draft, and leaving keeps it instead of asking.
const ann = readFileSync(new URL('./announcements/AnnouncementManager.tsx', import.meta.url), 'utf8');
const form = ann.slice(ann.indexOf('function AnnouncementForm('));
assert(/if \(dirty\) putDraft<AnnDraft>\('announcement', owner, draftId,/.test(form)
  && /else dropDraft\('announcement', owner, draftId\);/.test(form), 'the announcement form saves every change');
assert((form.match(/dropDraft\('announcement', owner, draftId\);\s*on(Back|Close)\(\);/g) ?? []).length === 2, 'Post and Delete remove the draft');
assert(form.includes("const leave = (go: () => void) => (owner ? go() : askToClose(formChanged(fields, opened), go));"), 'leaving keeps the draft');
assert(/getDraft<AnnDraft>\('announcement', owner, `edit-\$\{a\.id\}`\)/.test(ann) && ann.includes('<DraftsList'), 'Edit carries on from a post\'s draft, and the list shows the drafts');

// "Also email everyone" (#email-opt-in) is never kept: no draft, no saved post
// and no prop brings the tick back.
assert(!/emailAll/.test(ann) && form.includes('const draftJson = JSON.stringify(draftFields);')
  && /const \[on, setOn\] = useState\(false\);/.test(readFileSync(new URL('./announcements/AnnounceEmail.tsx', import.meta.url), 'utf8')), 'the email box starts unticked and no draft carries it');

// Whose phones the alert goes to (#announce-push): in the draft, in what
// counts as a change, and in the save, where nobody picked means no field.
assert(ann.includes("...(__ORG_PERSONNEL__ ? { sections: postSections(a ?? {}) } : {}),")
  && (form.match(/downTime, \.\.\.\(__ORG_PERSONNEL__ \? \{ sections: alertTo!\[0\] \} : \{\}\) \};/g) ?? []).length === 2
  && form.includes('const alertTo = __ORG_PERSONNEL__ ? useState<string[]>(start.sections ?? []) : undefined;')
  && form.includes('...(__ORG_PERSONNEL__ ? { sections: alertTo![0].length ? alertTo![0] : undefined } : {}),'), 'the draft and the save carry the sections');
const alertRow = readFileSync(new URL('./announcements/AnnounceAlert.tsx', import.meta.url), 'utf8');
assert(alertRow.includes('contractedSections(personnel)') && readFileSync(new URL('./office/OfficeView.tsx', import.meta.url), 'utf8').includes('contractedSections(personnel)'),
  'the form offers the sections Write to players offers');
assert(/Everyone can still read the post\./.test(alertRow) && /in \$\{group\}/.test(alertRow) && /saving it sends no new alert/.test(alertRow), 'and says that the sections limit the alert, not the reading');

const office = readFileSync(new URL('./office/OfficeView.tsx', import.meta.url), 'utf8');
assert(office.includes("putDraft('broadcast', owner, draftId, d)")
  && office.includes("if (ok) { dropDraft('broadcast', owner, draftId); load(null); onSent(); }")
  && office.includes('<DraftsList'), 'Write to players saves as it is typed and removes the draft only once sent');

console.log('drafts.selfcheck: ok');
