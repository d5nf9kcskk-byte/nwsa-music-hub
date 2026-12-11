/**
 * Pins the screens' small rules (#messages). Run:
 *   node --experimental-strip-types src/director/office/officeCore.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import {
  DAILY_MAIL_CAP, clearDrafts, hasTaxId, memberUnread, msgDraftKey, officeDraftKey, previewReach, readStamp, sectionSlug, settleSend, linkOk, staffUnread, tally,
  type ThreadSummary,
} from './officeCore.ts';
import { MAIL_LINE, parseRequest, planRecipients } from '../../../functions/src/memberMail.ts';

function assert(cond: unknown, msg: string): void { if (!cond) throw new Error(msg); }

const t = (o: Partial<ThreadSummary>): ThreadSummary => ({ personnelId: 'p', name: 'P', lastAt: 100, lastFrom: 'member', lastText: '', ...o });
assert(staffUnread(t({})) && !staffUnread(t({ staffReadAt: 100 })) && !staffUnread(t({ lastFrom: 'staff' })), 'the office has unread only for a player\'s message newer than its mark');
assert(memberUnread(t({ lastFrom: 'staff' })) && !memberUnread(t({ lastFrom: 'staff', memberReadAt: 100 })) && !memberUnread(t({})) && !memberUnread(null), 'a player has unread only for an office message newer than their mark');
assert(readStamp(t({ lastAt: 9e12 }), 5) === 9e12, 'a mark never sits behind a message dated by a faster clock');

assert(sectionSlug(' Violin I ') === 'violin-i' && sectionSlug('Low Brass/Tuba') === 'low-brass-tuba', 'a section becomes a document id');
assert(linkOk('https://chat.whatsapp.com/abc') && !linkOk('http://x.org') && !linkOk('javascript:alert(1)') && !linkOk('https://a b') && !linkOk('https://x.org/' + 'a'.repeat(290)), 'chat links are https, one word, short');
assert(tally([{ personnelId: 'a', name: 'A', state: 'sent' }, { personnelId: 'b', name: 'B', state: 'failed' }, { personnelId: 'c', name: 'C', state: 'sent' }]) === 'Sent 2 · Failed 1', 'a Sent row says the counts');

// The preview and the function agree, on every audience, on a roster with every awkward case.
const roster = [
  { id: 'a', section: 'Cello', status: 'Contracted' }, { id: 'b', section: ' cello', status: 'Contracted' },
  { id: 'c', section: 'Cello', status: 'SubList' }, { id: 'd', section: 'Cello', status: 'Inactive' },
  { id: 'e', section: 'Viola', status: 'Contracted' }, { id: 'f', section: 'Viola', status: 'Contracted' }, { id: 'g', section: 'Viola', status: 'Contracted' },
];
const mail: Record<string, string> = { a: 'a@x.org', b: 'bad', c: 'c@x.org', d: 'd@x.org', e: 'v@x.org', f: 'V@x.org' };
const people = roster.map(p => ({ id: p.id, data: { name: p.id, section: p.section, status: p.status } }));
for (const req of [{ audience: 'all' as const }, { audience: 'section' as const, section: 'CELLO' }, { audience: 'person' as const, personnelId: 'c' }, { audience: 'person' as const, personnelId: 'd' }]) {
  const server = planRecipients(req, people, id => mail[id]);
  const client = previewReach(req, roster, id => mail[id]);
  assert(server.send.length === client.send && server.skipped.length === client.noAddress, `preview matches the function for ${JSON.stringify(req)}: ${JSON.stringify(client)} vs ${server.send.length}/${server.skipped.length}`);
}
// "One section" with none picked reaches nobody, as the function refuses the request.
// (A Contracted player with no section would otherwise match the blank.)
const blank = { audience: 'section' as const, section: ' ' };
const unsectioned = [...roster, { id: 'h', section: '', status: 'Contracted' }];
const blankReach = previewReach(blank, unsectioned, id => (id === 'h' ? 'h@x.org' : mail[id]));
assert(blankReach.send === 0 && blankReach.noAddress === 0
  && parseRequest({ byEmail: 'a@x.org', subject: 's', body: 'b', ...blank }) === null, 'no section picked reaches nobody, as the function says');
assert(DAILY_MAIL_CAP === MAIL_LINE.broadcast, 'the Write screen states where the function stops a broadcast');

// A message box refuses a Social Security or bank-style number, and only that.
for (const yes of ['123-45-6789', 'my ssn is 123456789.', 'acct 123 45 6789']) assert(hasTaxId(yes), `refuses "${yes}"`);
for (const no of ['call me at 305-555-1234', '3055551234', 'Miami FL 33133-1234', '12345678', 'Dec 12, 7:30 PM', '123-456789', '1234567890']) assert(!hasTaxId(no), `lets "${no}" through`);
const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
// Every box whose words are kept (thread, broadcast, request, the answer to one) refuses one on submit.
assert(/if \(hasTaxId\(text\)\)/.test(src('./ThreadPanel.tsx')), 'the message box refuses a tax number');
assert(/if \(hasTaxId\(`\$\{subject\}\\n\$\{body\}`\)\)/.test(src('./OfficeView.tsx')), 'Write to players refuses a tax number in the subject or body');
assert(/if \(hasTaxId\(note\)\)/.test(src('../member/MemberRequests.tsx')), 'a player\'s request note refuses a tax number');
assert(/if \(hasTaxId\(note\)\)/.test(src('../requests/MemberRequestsView.tsx')), 'the office\'s answer note refuses a tax number');

// A send that waited on this device and is refused later is heard, not lost.
{
  const late: string[] = [];
  const reject = (code: string) => Object.assign(new Error(code), { code });
  let fail!: (e: unknown) => void;
  const pending = new Promise((_, no) => { fail = no; });
  const queued = await settleSend(pending, async () => 'queued', r => late.push(r));
  fail(reject('permission-denied'));
  await new Promise(r => setTimeout(r, 0));
  assert(queued === 'queued' && late.join() === 'refused', `a queued write refused later reaches onLate: ${queued} ${late}`);
  const refused = await settleSend(Promise.reject(reject('permission-denied')), w => w.then(() => 'saved' as const), r => late.push(`now-${r}`));
  const failed = await settleSend(Promise.reject(reject('unavailable')), w => w.then(() => 'saved' as const), r => late.push(`now-${r}`));
  const sent = await settleSend(Promise.resolve(), w => w.then(() => 'saved' as const), r => late.push(`now-${r}`));
  assert(refused === 'refused' && failed === 'failed' && sent === 'sent' && late.length === 1, 'an answer in time is the press\'s own, and onLate stays quiet');
  assert(/settleSend\(write, whenQueued, r => \{ reportWriteError\(/.test(src('./useOffice.ts')), 'the late failure also reaches the staff tray');
}

// Sign-out forgets every unsent draft, and the boxes keep their drafts under those keys.
{
  const m = new Map([[msgDraftKey('p1'), 'hi'], [officeDraftKey('p2'), 'yo'], ['hub.memberUid', 'u'], ['other', 'x']]);
  const store = { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, removeItem: (k: string) => { m.delete(k); } };
  clearDrafts(store);
  assert([...m.keys()].join() === 'hub.memberUid,other', `drafts are cleared and nothing else: ${[...m.keys()]}`);
  assert(src('./MemberMessages.tsx').includes('draftKey={msgDraftKey(') && src('./OfficeView.tsx').includes('draftKey={officeDraftKey('), 'the boxes keep drafts under the keys sign-out clears');
}

// An answered request is a record: neither the rules nor the hook delete one.
{
  const rules = src('../../../firestore.rules');
  const block = rules.slice(rules.indexOf('match /memberRequests/{doc}'), rules.indexOf('function memberRequestOk'));
  assert(/allow delete: if isStaff\(\) && resource\.data\.status == 'pending';/.test(block), 'the rules delete only a waiting request');
  assert(/async function remove\(r: MemberRequest\) \{\s*if \(r\.status !== 'pending'\) return;/.test(src('../hooks/useMemberRequests.ts')), 'the hook deletes only a waiting request');
}
console.log('officeCore self-check: all pass');
