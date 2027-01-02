/**
 * Pins the screens' small rules (#messages). Run:
 *   node --experimental-strip-types src/director/office/officeCore.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { messageQuestion, chosenPlayers, inboxRows, onlyBroadcasts, type Broadcast,
  BODY_MAX, DAILY_MAIL_CAP, STALE_MS, SUBJECT_MAX, announcementLink, announcementMail, askedAlready, postMailId, sendQuestion, broadcastPill, callChangeSubject, clearDrafts, hasTaxId, isChangedCall, memberUnread, msgDraftKey, officeDraftKey, previewReach, readStamp, rowLabel,
  lapsedWord, sectionSlug, settleSend, linkOk, staffUnread, tally, type ThreadSummary,
} from './officeCore.ts';
import { MAIL_LINE, capDay, isDocId, parseRequest, planRecipients, preview } from '../../../functions/src/memberMail.ts';
import { mailCapDay, mailLeft, newestLine } from './officeCore.ts';

function assert(cond: unknown, msg: string): void { if (!cond) throw new Error(msg); }

const t = (o: Partial<ThreadSummary>): ThreadSummary => ({ personnelId: 'p', name: 'P', lastAt: 100, lastFrom: 'member', lastText: '', ...o });
assert(staffUnread(t({})) && !staffUnread(t({ staffReadAt: 100 })) && !staffUnread(t({ lastFrom: 'staff' })), 'the office has unread only for a player\'s message newer than its mark');
assert(memberUnread(t({ lastFrom: 'staff' })) && !memberUnread(t({ lastFrom: 'staff', memberReadAt: 100 })) && !memberUnread(t({})) && !memberUnread(null), 'a player has unread only for an office message newer than their mark');
assert(readStamp(t({ lastAt: 9e12 }), 5) === 9e12, 'a mark never sits behind a message dated by a faster clock');

assert(sectionSlug(' Violin I ') === 'violin-i' && sectionSlug('Low Brass/Tuba') === 'low-brass-tuba', 'a section becomes a document id');
assert(linkOk('https://chat.whatsapp.com/abc') && !linkOk('http://x.org') && !linkOk('javascript:alert(1)') && !linkOk('https://a b') && !linkOk('https://x.org/' + 'a'.repeat(290)), 'chat links are https, one word, short');
assert(tally([{ personnelId: 'a', name: 'A', state: 'sent' }, { personnelId: 'b', name: 'B', state: 'failed' }, { personnelId: 'c', name: 'C', state: 'sent' }]) === 'Emailed 2 · Failed 1', 'a Sent row says the counts');
// The Sent list says what arrived, what failed and what waits; a wait past a day did not go.
const NOW = 10 * STALE_MS;
assert(tally([{ personnelId: 'a', name: 'A', state: 'queued', updatedAt: NOW - 60_000 }, { personnelId: 'b', name: 'B', state: 'queued', updatedAt: NOW - STALE_MS - 1 }, { personnelId: 'c', name: 'C', state: 'shared' }], NOW)
  === 'Waiting 1 · Not emailed 1 · Same email 1', 'a row still waiting after a day reads Not emailed; a shared address reads Same email');
assert(rowLabel({ state: 'queued', updatedAt: NOW - STALE_MS - 1 }, NOW) === 'Not emailed' && rowLabel({ state: 'sent', updatedAt: 0 }, NOW) === 'Emailed' && rowLabel({ state: 'hub', updatedAt: 0 }, NOW) === 'Sent', 'only a waiting row goes stale');
const pill = (counts: { send: number; noAddress: number; sent?: number; failed?: number }, queuedAt = NOW - 60_000, status: 'queued' | 'refused' = 'queued') => broadcastPill({ status, counts, queuedAt }, NOW);
assert(pill({ send: 10, noAddress: 0, sent: 7, failed: 1 }).text === 'Emailed 7 · Failed 1 · Waiting 2' && pill({ send: 10, noAddress: 0, sent: 7, failed: 1 }).tone === 'failed', 'the pill: emailed, failed, waiting');
assert(pill({ send: 3, noAddress: 0, sent: 3 }).text === 'Emailed 3' && pill({ send: 3, noAddress: 0, sent: 3 }).tone === 'sent', 'all arrived');
assert(pill({ send: 3, noAddress: 0, sent: 0, failed: 0 }).text === 'Waiting 3' && pill({ send: 3, noAddress: 0, sent: 0, failed: 0 }, NOW - STALE_MS - 1).text === 'Not emailed 3'
  && pill({ send: 3, noAddress: 0, sent: 0, failed: 0 }, NOW - STALE_MS - 1).tone === 'failed', 'a wait older than a day reads as not emailed');
// A request queued before the counts existed ({ send, noAddress } only) went out; nothing tallied it. Never "Not sent".
assert(pill({ send: 12, noAddress: 1 }, NOW - 9 * STALE_MS).text === 'To 12 players' && pill({ send: 12, noAddress: 1 }, NOW - 9 * STALE_MS).tone === 'plain'
  && pill({ send: 1, noAddress: 0 }, NOW - 9 * STALE_MS).text === 'To 1 player' && pill({ send: 0, noAddress: 2 }).text === 'Nothing to send',
  'an old request with no sent or failed count says whom it went to, in no colour, however old');
assert(broadcastPill({ status: 'refused', queuedAt: NOW }, NOW).text === 'Not sent' && broadcastPill({ queuedAt: NOW }, NOW).text === 'Waiting', 'a refused request, and one the function has not reached');
// Send later (#send-later): Scheduled until its time, Waiting for the minute's
// sweep, Not sent a day after its time with nothing done; a send counts its
// day from the send time, not from when it was written.
assert(broadcastPill({ queuedAt: NOW - 9 * STALE_MS, sendAt: NOW + 60_000 }, NOW).text === 'Scheduled' && broadcastPill({ queuedAt: NOW, sendAt: NOW + 60_000 }, NOW).tone === 'plain', 'a message set to send later reads Scheduled');
assert(broadcastPill({ queuedAt: NOW - 9 * STALE_MS, sendAt: NOW - 60_000 }, NOW).text === 'Waiting' && broadcastPill({ queuedAt: NOW, sendAt: NOW - STALE_MS - 1 }, NOW).text === 'Not sent', 'then Waiting, then Not sent a day on');
assert(broadcastPill({ status: 'sending', queuedAt: NOW, sendAt: NOW - 60_000 }, NOW).text === 'Waiting', 'claimed by the sweep: on its way');
assert(broadcastPill({ status: 'queued', queuedAt: NOW - 9 * STALE_MS, sendAt: NOW - 60_000, counts: { send: 3, noAddress: 0, sent: 0, failed: 0 } }, NOW).text === 'Waiting 3', 'a late send is not stale for its writing date');
// A changed call's button: when it shows, and what the subject says.
assert(isChangedCall({ status: 'Cancelled' }) && isChangedCall({ status: 'Scheduled', changeNote: 'Now 7 PM' }) && isChangedCall({ changeFrom: { date: '2026-01-01' } })
  && !isChangedCall({ status: 'Scheduled', changeNote: '  ' }) && !isChangedCall({ status: 'Scheduled' }), 'only a moved, changed or cancelled call offers the email');
assert(callChangeSubject({ status: 'Cancelled', type: 'Rehearsal' }, 'Sat, Jan 9') === 'Cancelled: Rehearsal, Sat, Jan 9'
  && callChangeSubject({ status: 'Scheduled', title: ' Gala ', type: 'Concert' }, 'Sun, Jan 10') === 'Changed: Gala, Sun, Jan 10'
  && callChangeSubject({ title: 'x'.repeat(400) }, 'd').length <= 150, 'the subject names the change, the call and its day, within the ceiling');

// The preview and the function agree, on every audience, on a roster with every awkward case.
const roster = [
  { id: 'a', section: 'Cello', status: 'Contracted' }, { id: 'b', section: ' cello', status: 'Contracted' },
  { id: 'c', section: 'Cello', status: 'SubList' }, { id: 'd', section: 'Cello', status: 'Inactive' },
  { id: 'e', section: 'Viola', status: 'Contracted' }, { id: 'f', section: 'Viola', status: 'Contracted' }, { id: 'g', section: 'Viola', status: 'Contracted' },
];
const mail: Record<string, string> = { a: 'a@x.org', b: 'bad', c: 'c@x.org', d: 'd@x.org', e: 'v@x.org', f: 'V@x.org' };
const people = roster.map(p => ({ id: p.id, data: { name: p.id, section: p.section, status: p.status } }));
const also = new Set(['c', 'd', 'e', 'g']);
for (const req of [{ audience: 'all' as const }, { audience: 'section' as const, section: 'CELLO' }, { audience: 'person' as const, personnelId: 'c' }, { audience: 'person' as const, personnelId: 'd' },
  { audience: 'call' as const, eventId: 'ev' }, { audience: 'section' as const, section: 'Cello' }]) {
  for (const set of [new Set<string>(), also]) {
    const server = planRecipients(req, people, id => mail[id], set);
    const client = previewReach(req, roster, id => mail[id], set);
    assert(server.send.length === client.send && server.skipped.length === client.noAddress && server.shared.length === client.shared,
      `preview matches the function for ${JSON.stringify(req)} (${set.size}): ${JSON.stringify(client)} vs ${server.send.length}/${server.skipped.length}/${server.shared.length}`);
  }
}
assert(previewReach({ audience: 'call' }, roster, id => mail[id], also).send === 0, 'no call picked reaches nobody, as the function refuses the request');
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
assert(/if \(hasTaxId\(note\) \|\| \(!other && !sick && hasTaxId\(more\)\)\)/.test(src('../member/MemberRequests.tsx')), 'a player\'s request note and "Anything else?" refuse a tax number');
assert(/if \(hasTaxId\(note\)\)/.test(src('../requests/MemberRequestsView.tsx')), 'the office\'s answer note refuses a tax number');

// Write says how many emails are left today, from the function's own count
// (memberMailCaps/<UTC day>), and Send stays off for a message that needs more.
for (const t of [Date.UTC(2026, 11, 11, 23, 59, 59), Date.UTC(2026, 11, 12, 0, 0, 0), Date.UTC(2027, 6, 1, 4, 0, 0)]) {
  assert(mailCapDay(t) === capDay(t), `the screen reads the day the function counts on (${capDay(t)})`);
}
assert(mailLeft(undefined) === 175 && mailLeft(12) === 163 && mailLeft(175) === 0 && mailLeft(300) === 0, 'left today is the broadcast line less the day\'s count, never below 0');
{
  const view = src('./OfficeView.tsx'), hook = src('./useOffice.ts');
  assert(/onSnapshot\(doc\(db, 'memberMailCaps', day\), snap => setGot\(\{ day, left: mailLeft\(snap\.get\('count'\)\) \}\)/.test(hook)
    && /if \(!db \|\| gate !== 'open'\) return;\s*return onSnapshot\(doc\(db, 'memberMailCaps'/.test(hook), 'the count is read live, for the office only');
  assert(/const left = gate === 'open' && got\?\.day === day \? got\.left : null;/.test(hook), 'only this day\'s count is shown: yesterday\'s never gates a send');
  assert(/useState\(\(\) => mailCapDay\(Date\.now\(\)\)\)/.test(hook) && /const toToday = \(\) => setDay\(mailCapDay\(Date\.now\(\)\)\);/.test(hook)
    && /setTimeout\(toToday, DAY_MS - \(Date\.now\(\) % DAY_MS\) \+ 1000\)/.test(hook),
    'at UTC midnight the screen moves to the new day\'s count');
  assert(/document\.addEventListener\('visibilitychange', toToday\)/.test(hook) && /document\.removeEventListener\('visibilitychange', toToday\)/.test(hook),
    'a tab that comes back reads today\'s count, not the day its timer froze on');
  assert(/\{email && left !== null && <> <strong>\{left\} of \{DAILY_MAIL_CAP\} emails left today\.<\/strong><\/>\}/.test(view), 'Write says "N of 175 emails left today" once the box is ticked');
  assert(/const tooMany = mails && !later && picked && left !== null && reach\.send > left;/.test(view) && /players\.length > 0 && !tooMany && timeOk;/.test(view)
    && /\{tooMany && <p role="alert"/.test(view), 'Send is off, with the reason, for a message that needs more than are left today');
  // Send later (#send-later): today's count does not gate a message for another
  // time (it meets the count of the day it goes out on); a time that has
  // passed, or none, keeps Schedule off; the request carries the time.
  assert(/const timeOk = !later \|\| \(sendAt !== undefined && sendAt > tick\);/.test(view) && /sendAt: at,/.test(view)
    && /<SendWhen verb="Send" later=\{later\}/.test(view) && /\.\.\.\(req\.sendAt \? \{ sendAt: req\.sendAt \} : \{\}\)/.test(hook),
    'Write can send later, at a time still to come, and the request says when');
  // Only where the server's sweep is deployed: it needs Cloud Scheduler (#385),
  // so without features.sendLater there is no Later, and no draft brings one back.
  assert(/const CAN_LATER = ORG\.features\.sendLater === true;/.test(view) && /\{CAN_LATER && \(\s*<WhenCard/.test(view)
    && (view.match(/setLaterOn\(CAN_LATER && \(/g) ?? []).length === 1 && /useState\(CAN_LATER && \(resume/.test(view),
    'Later shows only where the org sends later');
  assert(/const waitingToSend = !b\.status && !!b\.sendAt && b\.sendAt > now;/.test(view) && /Cancel this message/.test(view)
    && /await deleteDoc\(doc\(db, 'memberMailQueue', id\)\)/.test(hook), 'Sent offers Cancel on a message waiting for its time, and Cancel deletes the request');
  // The read is AISO's alone, owner or director (Admin on AISO) only, and nobody writes it.
  const aiso = src('../../../firestore.aiso.rules'), school = src('../../../firestore.rules');
  assert((aiso.match(/match \/memberMailCaps\//g) ?? []).length === 1
    && /match \/memberMailCaps\/\{day\} {2}\{ allow read: if isStaff\(\); allow write: if false; \}/.test(aiso) && !/memberMailCaps/.test(school),
    'the day\'s count: an owner or director (Admin on AISO) read in AISO\'s rules, none in the school\'s');
}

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
// While it waits, the office may remove it and the player may withdraw their own.
{
  const rules = src('../../../firestore.rules');
  const block = rules.slice(rules.indexOf('match /memberRequests/{doc}'), rules.indexOf('function memberRequestOk'));
  assert((block.match(/allow delete/g) ?? []).length === 1
    && /allow delete: if resource\.data\.status == 'pending' && \(isStaff\(\) \|\| isMemberOf\(resource\.data\.personnelId\)\);/.test(block),
    'the rules delete only a waiting request: the office\'s, or the player\'s own');
  const hook = src('../hooks/useMemberRequests.ts');
  assert(/async function remove\(r: MemberRequest\) \{\s*if \(r\.status !== 'pending'\) return;/.test(hook), 'the hook deletes only a waiting request');
  assert(/async function withdraw\(r: MemberRequest, [^{]*\): Promise<SendResult> \{\s*if \(r\.status !== 'pending'\) return 'refused';/.test(hook), 'a player withdraws only a waiting request');
  const page = src('../member/MemberRequests.tsx');
  assert(/\{r\.status === 'pending' && !preview && \(\s*<button [^>]*onClick=\{\(\) => void takeBack\(r\)\}>Withdraw<\/button>/.test(page)
    && /if \(!\(await ask\(`Withdraw your request/.test(page), 'Withdraw shows on a waiting request only, never in the Player view, and asks first');
  assert(/if \(kind === 'part' && askedAlready\(requests, kind, chosen\.id\)\) \{ setSent\('dupPiece'\); return; \}/.test(page),
    'a second sheet music request for a piece that already waits is refused before it is sent');
}
{
  const asks = [
    { kind: 'timeOff', status: 'pending', eventId: 'e1' },
    { kind: 'timeOff', status: 'declined', eventId: 'e2' },
    { kind: 'part', status: 'pending', pieceId: 'p1' },
  ];
  assert(askedAlready(asks, 'timeOff', 'e1') && askedAlready(asks, 'part', 'p1'), 'a request still waiting for the same call or piece is a second ask');
  assert(!askedAlready(asks, 'timeOff', 'e2') && !askedAlready(asks, 'timeOff', 'e3') && !askedAlready(asks, 'part', 'e1') && !askedAlready(asks, 'timeOff', 'p1'),
    'an answered request, another call, or the other kind is not');
  assert(lapsedWord(null, false) === 'No answer (the call was cancelled)' && lapsedWord({ status: 'Cancelled' }, false) === 'No answer (the call was cancelled)',
    'a waiting request on a call that is gone or cancelled says so');
  assert(lapsedWord({ status: 'Scheduled' }, true) === 'No answer (the call is over)' && lapsedWord({}, false) === '',
    'one on a call that is over says so; one on a call still to come stays Waiting');
}

// Answering a request stays ONE batch: the answer, the Excused mark and the thread line.
{
  const hook = src('../hooks/useMemberRequests.ts');
  const decide = hook.slice(hook.indexOf('async function decide('), hook.indexOf('async function remove('));
  assert((decide.match(/writeBatch\(/g) ?? []).length === 1 && /b\.update\(doc\(dbRef, 'memberRequests'/.test(decide) && /b\.set\(doc\(collection\(dbRef, 'threads', r\.personnelId, 'messages'\)\)/.test(decide)
    && /b\.commit\(\)/.test(decide) && !/addDoc|updateDoc|setDoc/.test(decide), 'a request is answered in one batch, the thread line inside it');
}

// Mark sent (#contract-mail): the contract and its thread line in ONE batch, and the line tagged.
{
  const pm = src('../personnel/PersonnelManager.tsx');
  const fn = pm.slice(pm.indexOf('async function markSent('));
  assert((fn.match(/writeBatch\(/g) ?? []).length === 1 && fn.includes("b.update(doc(dbRef, 'contracts', c.id), { status: 'Sent'")
    && fn.includes("b.set(doc(collection(dbRef, 'threads', c.personnelId, 'messages'))") && fn.includes('contractId: c.id') && fn.includes('b.commit()')
    && !/addDoc|updateDoc|setDoc/.test(fn), 'Mark sent moves the contract and posts its thread line in one batch');
  assert(fn.includes("c.status === 'Draft'") && fn.includes('contractReadyLine(contractLabel('), 'the line is posted when a draft goes out, in the one wording');
  assert((pm.match(/void markSent\(/g) ?? []).length === 2 && !/forEach\(c => void updateContract\(c\.id, \{ status: 'Sent' \}\)\)/.test(pm), 'both Mark sent buttons go through it');
}

// Players on one call, and a section's extra seats: the Write screen asks what the function asks.
{
  const ov = src('./OfficeView.tsx');
  assert(ov.includes('events.filter(e => e.date >= today && e.date <= callsUntil(today))') && ov.includes('playersCalled(contracts, call, [...ahead.filter(e => e.id !== call.id), call])')
    && ov.includes('sectionDoublers(next ? concertDocs.find(d => d.id === next.id)?.doubles : [], section)') && ov.includes('nextConcert(ahead, today)'),
    'the preview reaches the call\'s players and the section\'s extra seats over the players\' own window');
  assert(ov.includes('callChangeSubject(seed, fmtShortDate(seed.date))') && !/send\(\{[^}]*\}\)\s*;?\s*\}\s*,\s*\[/.test(ov), 'a changed call opens Write prefilled; only Send sends');
  const ef = src('../schedule/EventForm.tsx');
  assert(ef.includes('isChangedCall(saved)') && ef.includes('`/director/messages?event=${encodeURIComponent(tell)}`'), 'a changed call offers "Write to the players on this call", which only opens Write');
  // The drawer's Back entry (and the phone day page's) is popped when they
  // close: a pushed move lands back on Schedule (seen in the fixtures), so
  // Messages takes that entry instead, with no timer.
  const wtc = ef.slice(ef.indexOf('const writeToCall = () => {'), ef.indexOf('return (', ef.indexOf('const writeToCall = () => {')));
  assert(/onClose\(\);\s*navigate\(to, \{ replace: leaveOverlays\(\) \}\);/.test(wtc) && !/setTimeout|addEventListener/.test(wtc), 'the button closes the drawer and Messages takes its history entry, with no timer');
  assert(/const office = runsTheOffice\(useCurrentDirector\(\)\);\s*const tell = gate === 'open' && office && /.test(ef), 'only the Owner or an Admin is offered the button: Personnel cannot send');
  assert(src('../DirectorApp.tsx').includes('<OfficeView key={intentKey} eventId={intent.eventId}'), 'Messages opens on the call the button named');
  // Chat links and the website form are under More, and a new website message is counted on More itself, never only inside it.
  assert(/const MORE: typeof PANES = \[\{ id: 'links', label: 'Chat links' \}, \{ id: 'form', label: 'Website form' \}\];/.test(ov) && /badge=\{formNew > 0 \? <span className="off-badge">\{formNew\}/.test(ov)
    && /formNew=\{newMsgCount\}/.test(src('../DirectorApp.tsx')) && /\{icon\} \{label\}\{badge\}/.test(src('../personnel/PersonnelMenu.tsx'))
    && ov.includes("{MORE.filter(p => p.id !== 'form' || form).map(p => (") && ov.includes("{pane === 'links' && <ChatLinks />}") && ov.includes("{pane === 'form' && form}"), 'More offers both and opens them, and the count of new website messages stands on it');
}

// leaveOverlays, run against a browser's history: Messages takes the
// overlays' Back entry, stays put when they unmount, and Back returns to
// Schedule. With the drawer alone (a laptop) and with the day page under it
// (a phone, where the day page keeps the entry until Schedule unmounts).
{
  const entries: string[] = [];
  let at = 0;
  const pops = new Set<() => void>();
  const tick = () => new Promise(r => setTimeout(r, 0));
  const settle = async () => { for (let i = 0; i < 5; i++) await tick(); };
  (globalThis as { window?: unknown }).window = {
    history: {
      get state() { return { idx: at }; },
      pushState(_s: unknown, _t: string, url?: string) { entries.splice(at + 1, Infinity, url ?? entries[at]); at++; },
      replaceState(_s: unknown, _t: string, url?: string) { entries[at] = url ?? entries[at]; },
      back() { setTimeout(() => { at = Math.max(0, at - 1); for (const f of [...pops]) f(); }, 0); },
    },
    addEventListener: (_: string, f: () => void) => { pops.add(f); },
    removeEventListener: (_: string, f: () => void) => { pops.delete(f); },
  };
  const { leaveOverlays, registerOverlayClose } = await import('../../shared/overlayBack.ts');
  const navigate = (to: string, o: { replace: boolean }) => o.replace ? window.history.replaceState(null, '', to) : window.history.pushState(null, '', to);
  const to = '/director/messages?event=e1';
  for (const phone of [false, true]) {
    entries.splice(0, Infinity, '/director/schedule'); at = 0;
    const day = phone ? registerOverlayClose(() => {}) : () => {};
    const drawer = registerOverlayClose(() => {});
    await settle();
    assert(entries.length === 2 && at === 1, 'open overlays keep one Back entry on top');
    drawer(); // onClose: the drawer unmounts
    navigate(to, { replace: leaveOverlays() });
    await settle();
    day(); // Schedule unmounts, and the day page with it
    await settle();
    assert(entries[at] === to && at === 1 && entries[0] === '/director/schedule',
      `${phone ? 'phone' : 'laptop'}: Messages stays, and Back returns to Schedule (at ${entries[at]})`);
  }
  const before = entries.length;
  navigate('/director/today', { replace: leaveOverlays() });
  assert(entries.length === before + 1, 'with no overlay open it is an ordinary move');
}
// An announcement's "Also email everyone" (#announce-email) is a Write to
// players request to all contracted players, through the same queue, and
// nothing else: one question, one tax-number refusal, one daily count.
{
  const URL0 = 'https://hub.example.org/';
  const r = announcementMail({ id: 'abc', title: '  Snow day  ', body: '**Bring** [the map](https://x.org/m)\n- one\n[home](/today)' }, URL0);
  assert(Object.keys(r).sort().join() === 'audience,body,email,postId,subject' && r.audience === 'all' && r.email === true && r.postId === 'abc', 'the email goes to all contracted players, and carries its tick and its post');
  assert(r.subject === 'Snow day', 'the title is the subject');
  assert(r.body === 'Bring the map (https://x.org/m)\n• one\nhome (https://hub.example.org/today)\n\nRead it in the Hub:\nhttps://hub.example.org/announcements#ann-abc',
    'rich text reads as plain text (a link keeps its address, an in-app one made whole), then the link to the post');
  assert(announcementMail({ id: 'x', title: 'T', body: '# Big news\n[Serif words](font:serif) and __under__ ~~gone~~\n> quoted\n-# small print' }, URL0).body.startsWith('Big news\nSerif words and under gone\nquoted\nsmall print\n\n'),
    'headings, fonts, underline, strike, quotes and small print leave no marks in the email');
  assert(announcementLink(URL0, 'abc') === 'https://hub.example.org/announcements#ann-abc', 'the link is the post\'s own address');
  const req = parseRequest({ byEmail: 'office@example.org', ...r });
  assert(req && req.audience === 'all' && req.subject === r.subject && req.body === r.body, 'the function takes it as it takes any Write to players request');
  assert(announcementMail({ id: 'abc', title: 'T' }, URL0).body === 'Read it in the Hub:\nhttps://hub.example.org/announcements#ann-abc', 'a post with no text sends its link');
  const long = announcementMail({ id: 'abc', title: 'x'.repeat(400), body: 'word '.repeat(2000) }, URL0);
  assert(long.subject.length === SUBJECT_MAX && long.body.length <= BODY_MAX && long.body.endsWith('#ann-abc') && long.body.includes('(cut short; the rest is in the Hub)')
    && !!parseRequest({ byEmail: 'office@example.org', ...long }), 'a long post is cut to the rules\' ceilings, never refused, and keeps its link');
  assert(sendQuestion({ send: 1, noAddress: 2, shared: 1 }, 'all contracted players')
    === 'Email 1 player (all contracted players)? 2 players have no email on file and will not get it. 1 player shares an address with another player and will get that one email. This cannot be unsent.',
  'the one question before an email goes');
  assert(sendQuestion({ send: 3, noAddress: 0, shared: 0 }, 'all contracted players', 'Mon, Dec 21, 8:00 AM')
    === 'Email 3 players (all contracted players) on Mon, Dec 21, 8:00 AM? You can cancel it under Sent until then.',
  'a message set to send later is asked about with its time');
  const box = src('../announcements/AnnounceEmail.tsx'), form = src('../announcements/AnnouncementManager.tsx'), view = src('./OfficeView.tsx');
  assert(view.includes("if (!(await ask(messageQuestion(players.length, mails ? reach.send : 0, target, at ? fmtWhen(at, TZ, deviceElsewhere(TZ)) : undefined), 'Send'))) return;")
    && !view.includes('This cannot be unsent.')
    && box.includes("!(await ask(sendQuestion(reach, TARGET, at ? fmtWhen(at, TZ, deviceElsewhere(TZ)) : undefined), 'Send'))") && form.includes('? await emailStep!.current?.prepare('),
  'each asks its own question before it goes, now or later');
  assert(box.includes('const { send, cancel, waiting } = useBroadcasts();')
    && box.includes("const mail = { ...announcementMail({ id, title, body }, ORG.publicUrl), ...(at ? { sendAt: at } : {}) };")
    && box.includes('void send(mail, reach, at ? postMailId(id, at) : undefined)')
    && !/addDoc|setDoc|deleteDoc|collection\(|'mail'/.test(box), 'the announcement email is one useBroadcasts request and no other write');
  assert(box.includes("previewReach({ audience: 'all' },") && box.includes('const left = useMailLeft();')
    && box.includes('const tooMany = !at && left !== null && reach.send > left;') && box.includes('const mails = offered && on && reach.send > 0 && !tooMany;'),
  'it counts who it reaches as Write does; over the day\'s count a post going up now posts without the email, and a later one meets its own day\'s count');
  assert(box.includes('if (hasTaxId(`${title}\\n${body}`)) { setTaxId(true); return false; }'), 'a tax number stops the email and the post');
  assert(box.includes('const office = runsTheOffice(me);') && box.includes('const offered = office && everyone;'),
    'offered to the Owner and Admins (who may write the queue), for a post shown to Everyone, now or later');
  assert(form.includes("const AnnounceEmail = __ORG_PERSONNEL__ ? lazy(() => import('./AnnounceEmail')) : null;")
    && form.includes('if (__ORG_PERSONNEL__ && mail) void save.then(id => { if (id) mail(id); }, () => {});')
    && form.includes('if (__ORG_PERSONNEL__) return id;'), 'personnel builds only; the email goes once the post saved and has its id');
  // A post set to go up later emails at its post time (Grant, 2026-12-20).
  // One fixed id per post and time, which the function accepts, so the post's
  // form finds the waiting email again: a save cancels it before writing it
  // afresh (and writes nothing if the cancel failed, as the sweep took it),
  // and Delete and Archive cancel it.
  assert(postMailId('Ab3xYz09QrStUvWx12Cd', 1766322000000) === 'ann_Ab3xYz09QrStUvWx12Cd_1766322000000'
    && isDocId(postMailId('Ab3xYz09QrStUvWx12Cd', 1766322000000)), 'a scheduled post\'s email has one id the function takes');
  assert(box.includes('if (!was || await was.found === false || await cancel(was.id)) return true;')
    && box.includes('if (!mails) return lookup.current ? () => { void dropWaiting(); } : null;')
    && box.includes('drop() { void dropWaiting(); },') && /reportWriteError\('The email set to go out/.test(box)
    && box.includes('void dropWaiting().then(ok => { if (ok) void send('), 'saving the post replaces its waiting email, or cancels it when unticked');
  assert(box.includes('const id = postMailId(postId, postAt);') && !/setOn\(true\)|fromDraft|onChange\(true\)/.test(box)
    && box.includes('{pending && !(offered && on) && (') && box.includes('Saving now cancels it.'),
    'a post with an email waiting still opens unticked, and says that saving cancels it');
  assert(box.includes('drop() { void dropWaiting(); },')
    && (form.match(/if \(__ORG_PERSONNEL__\) emailStep!\.current\?\.drop\(\);/g) ?? []).length === 2,
  'Delete and Archive cancel the waiting email');
  assert(form.includes('at={isScheduling ? scheduledPreview : undefined} postId={announcement?.id} postAt={announcement?.publishAt}'),
    'the box is told when the post goes up and which saved post it is');
}

// A conversation's newest line is kept to 140 letters: one that was cut ends between two words, and says there is more.
{
  const long = preview('Could you tell me which door is open before the dress rehearsal, and whether the harp can come in through the loading dock at half past five, or later?');
  assert(long.length === 140 && /^Could you .*\S…$/.test(newestLine(long)) && long.startsWith(newestLine(long).slice(0, -1)) && long[newestLine(long).length - 1] === ' ', `a cut line ends at a whole word and "…": ${newestLine(long)}`);
  assert(newestLine('Thank you.') === 'Thank you.', 'a short one is as it was written');
}

// Nobody is emailed without a tick (#email-opt-in): every box starts off, a
// send turns it off, no draft holds it, and the words say who is emailed.
{
  const q = messageQuestion(12, 0, 'all contracted players');
  assert(q.startsWith('Send this message to 12 players (all contracted players)?') && q.includes('Nobody will be emailed.') && messageQuestion(2, 1, 'x').includes('1 player will also be emailed that they have a message, without the message itself.'), `the question says who is emailed: ${q}`);
  const ppl = [{ id: 'a', section: 'Cello', status: 'Contracted' }, { id: 'b', section: 'Cello', status: 'Contracted' }, { id: 'c', section: 'Cello', status: 'Inactive' }];
  assert(chosenPlayers({ audience: 'all' }, ppl).map(p => p.id).join() === 'a,b' && chosenPlayers({ audience: 'section' }, ppl).length === 0, 'a message goes to every chosen player, with or without an email');
  assert(broadcastPill({ status: 'queued', queuedAt: 0, counts: { hub: 12, send: 0, noAddress: 0, sent: 0, failed: 0 } }, 1).text === 'Sent to 12', 'a message with no email reads "Sent to 12"');
  assert(broadcastPill({ status: 'queued', queuedAt: 0, counts: { hub: 12, send: 9, noAddress: 3, sent: 8, failed: 1 } }, 1).text === 'Sent to 12 · Emailed 8 · Failed 1', 'an emailed one says both');
  const base = { personnelId: 'a', name: 'A', lastText: '' } as const;
  const only = { ...base, lastAt: 5, lastFrom: 'staff', broadcastAt: 5 } as const;
  const waits = { ...base, lastAt: 5, lastFrom: 'member', broadcastAt: 9 } as const;
  assert(onlyBroadcasts(only) && !onlyBroadcasts(waits) && memberUnread(only) && memberUnread(waits) && staffUnread(waits), "a message to many is new to the player and never hides the player's own message from the office");
  assert(!memberUnread({ ...waits, memberReadAt: readStamp(waits, 1) }), 'and reading the thread reads it');
  for (const f of ['./ThreadPanel.tsx', './OfficeView.tsx', '../requests/MemberRequestsView.tsx', '../member/MemberRequests.tsx']) {
    const s = src(f);
    assert(s.includes('const [email, setEmail] = useState(false);') && /setEmail\(false\)/.test(s) && !/setEmail\(true\)/.test(s), `${f}: the box starts off and a send turns it off`);
  }
  const hook = src('./useOffice.ts');
  assert(hook.includes('email: req.email,') && hook.includes('...(email ? { email: true } : {})'), 'the tick is written, and only as the sender set it');
}
// A message sent for the office shows as sent wherever the office looks (#sent-shows; Grant, 2027-01-01).
{
  const b = (o: Partial<Broadcast>): Broadcast => ({ id: 'b', byEmail: 'a@x.org', subject: 's', body: '', audience: 'section', section: 'Horn', queuedAt: 50, status: 'queued', counts: { hub: 4, send: 0, noAddress: 0 }, ...o });
  const only = t({ personnelId: 'only', lastAt: 50, lastFrom: 'staff', broadcastAt: 50 }), waits = t({ personnelId: 'waits', lastAt: 40, broadcastAt: 50 });
  const { rows, groupOnly } = inboxRows([only, waits], [
    b({ id: 'section' }), b({ id: 'all', audience: 'all', queuedAt: 30 }), b({ id: 'person', audience: 'person', queuedAt: 20 }), b({ id: 'call', audience: 'call', queuedAt: 1, sendAt: 60 }),
    b({ id: 'refused', status: 'refused' }), b({ id: 'later', status: undefined, counts: undefined, sendAt: 99 }), b({ id: 'post', postId: 'p' }), b({ id: 'nobody', counts: { hub: 0, send: 0, noAddress: 0 } }),
  ]);
  assert(rows.map(r => ('thread' in r ? r.thread.personnelId : r.sent.id)).join() === 'call,section,waits,all,person',
    'Conversations lists every message that went out, at the time it went, among the conversations');
  assert(groupOnly.map(x => x.personnelId).join() === 'only', 'a player who has only been sent such messages can still be found there');
  assert([only, waits].filter(staffUnread).length === 1, "and a message to many never raises the office's unread count or hides what a player wrote");
  const view = src('./OfficeView.tsx'), hook = src('./useOffice.ts');
  assert(view.includes('inboxRows(threads, broadcasts)') && view.includes('{rows.map(r =>') && view.includes('{groupOnly.map(threadRow)}'), 'the screen draws both lists');
  assert(view.includes("{b.byEmail === mine ? 'From you' : <>From <EmailText>{b.byEmail}</EmailText></>} to {sentTo(b, events, nameOf)}"), 'Sent says who each message is from and who it went to');
  assert(view.includes("{load === 'ok' && broadcasts.length === 0 && <p className=\"off-hint\">Nothing sent yet.</p>}") && (view.match(/Sent messages did not load/g) ?? []).length === 2
    && view.includes("load === 'failed' && <p role=\"alert\" className=\"off-hint off-warn\">Conversations did not load") && view.includes("empty={failed ? 'These messages did not load."),
  'a list that did not load says so, never "Nothing sent yet"');
  assert((hook.match(/setLoad\(answered\(snap\)\)/g) ?? []).length === 2 && hook.includes("(!snap.empty || !snap.metadata.fromCache ? 'ok' : 'loading')"), 'an empty list with no signal is no answer');
  assert(view.includes('{r.sent.subject}</span>') && view.includes('className="off-hint" style={WHOLE}>Sent by {r.sent.byEmail === mine') && view.includes("{b.counts?.hub ? 'The email did not go."), 'a sent row shows its subject and sender whole, and a stuck email never says to send the message twice');
  assert((hook.match(/watchCollection\(query\(/g) ?? []).length === 2 && (hook.match(/\(\) => setLoad\('failed'\)/g) ?? []).length === 2, 'both lists try again after a failure');
}
console.log('officeCore self-check: all pass');
