/**
 * Pins the broadcast rules (#messages). Run:
 *   node --experimental-strip-types functions/src/memberMail.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import {
  BODY_MAX, DAILY_CAP, INVITE_RESERVE, MAIL_LINE, MAIL_TTL_MS, OFFICE_RESERVE, MAX_RECIPIENTS, SEND_AHEAD_MAX_MS, SEND_LATE_LIMIT_MS, SUBJECT_MAX, buildBroadcastMail, buildContractMail, buildNudgeMail, buildOfficeAlertMail,
  NOT_TICKED_WORDS, OLD_COPY_WORDS, asksEmail, isSickNotice, audienceLine, broadcastText, pingLimitWords, capResetsAt, dailyLimitWords, errCode, greetingName, hubLink, isStaffEntry, memberMailError, mergeName, nudgeDue, parseRequest, planRecipients, preview, signsInMember, withinCap,
} from './memberMail.ts';

function assert(cond: unknown, msg: string): void { if (!cond) throw new Error(msg); }

/* ── the request is re-checked, not trusted ── */
const ok = { byEmail: 'd@x.org', subject: 'Hi', body: 'B', audience: 'all' };
assert(parseRequest(ok)?.audience === 'all', 'a good request parses');
assert(parseRequest({ ...ok, subject: ' ' }) === null, 'a blank subject is refused');
assert(parseRequest({ ...ok, subject: 'x'.repeat(SUBJECT_MAX + 1) }) === null, 'a long subject is refused');
assert(parseRequest({ ...ok, body: 'x'.repeat(BODY_MAX + 1) }) === null, 'a long body is refused');
assert(parseRequest({ ...ok, audience: 'section' }) === null, 'a section request names its section');
assert(parseRequest({ ...ok, audience: 'person', personnelId: 'a/b' }) === null, 'a person id that is a path is refused');
assert(parseRequest({ ...ok, audience: 'nobody' }) === null, 'an unknown audience is refused');
assert(!('to' in (parseRequest({ ...ok, to: ['x@y.org'] }) ?? {})), 'an address in the request is dropped, never used');
assert(parseRequest({ ...ok, audience: 'call' }) === null && parseRequest({ ...ok, audience: 'call', eventId: 'a/b' }) === null, 'a call request names one event by id');
assert(parseRequest({ ...ok, audience: 'call', eventId: 'ev1' })?.eventId === 'ev1' && !('eventId' in (parseRequest({ ...ok, eventId: 'ev1' }) ?? {})), 'only a call request carries its event');

/* ── who a request reaches ── */
const P = (id: string, name: string, section: string, status: string, extra = {}) => ({ id, data: { name, section, status, ...extra } });
const people = [
  P('a1', 'Ana Ruiz', 'Violin I', 'Contracted'), P('b2', 'Ben Okoye', 'Cello', 'Contracted'),
  P('c3', 'Cam Li', 'Cello', 'Contracted'), P('d4', 'Dee Poe', 'Cello', 'SubList'),
  P('e5', 'Eli Fox', 'Cello', 'Inactive'), P('f6', 'Fay Wu', 'Violin I', 'Contracted'),
];
const mails: Record<string, string> = { a1: 'ana@x.org', b2: 'ben@x.org', d4: 'dee@x.org', e5: 'eli@x.org', f6: 'ANA@x.org' };
const emailOf = (id: string) => mails[id];
const all = planRecipients({ audience: 'all' }, people, emailOf);
assert(all.send.map(s => s.personnelId).join() === 'a1,b2', 'everyone = Contracted players with an address; a shared address is mailed once');
assert(all.shared.length === 1 && all.shared[0].personnelId === 'f6' && all.shared[0].state === 'shared' && all.shared[0].with === 'Ana Ruiz',
  'the second player on a shared address gets a row that says so, naming who the one email went to');
assert(all.skipped.length === 1 && all.skipped[0].personnelId === 'c3' && all.skipped[0].state === 'no-address', 'a player with no address is named, not dropped');
assert(planRecipients({ audience: 'section', section: ' cello ' }, people, emailOf).send.map(s => s.personnelId).join() === 'b2', 'a section is Contracted players of that section, any case; SubList and Inactive are not');
assert(planRecipients({ audience: 'person', personnelId: 'd4' }, people, emailOf).send.length === 1, 'one named SubList player can be written to');
assert(planRecipients({ audience: 'person', personnelId: 'e5' }, people, emailOf).send.length === 0, 'an Inactive player never is');
assert(planRecipients({ audience: 'person', personnelId: 'zz' }, people, emailOf).send.length === 0, 'nor anyone not on the roster');
// A call's players are the set the function works out (playersCalled); a sub on it counts, an Inactive player never.
const onCall = planRecipients({ audience: 'call' }, people, emailOf, new Set(['b2', 'c3', 'd4', 'e5', 'zz']));
assert(onCall.send.map(s => s.personnelId).join() === 'b2,d4' && onCall.skipped.map(s => s.personnelId).join() === 'c3',
  'a call reaches the players it calls, subs included, never Inactive or off the roster');
assert(planRecipients({ audience: 'call' }, people, emailOf).send.length === 0, 'a call with nobody on it reaches nobody');
// A section also reaches who sits in it by an extra seat on the next concert (#doubling), once.
const withDoubler = planRecipients({ audience: 'section', section: 'Violin I' }, people, emailOf, new Set(['b2', 'e5', 'a1']));
assert(withDoubler.send.map(s => s.personnelId).join() === 'a1,b2', 'a section reaches its extra seats too, each player once, never Inactive');
const many = Array.from({ length: MAX_RECIPIENTS + 20 }, (_, i) => P(`p${i}`, `P ${i}`, 'S', 'Contracted'));
assert(planRecipients({ audience: 'all' }, many, id => `${id}@x.org`).send.length === MAX_RECIPIENTS, 'one request has a recipient ceiling');

/* ── the mail itself ── */
const req = parseRequest({ ...ok, subject: 'Dress, {name}', body: 'Hello {name} <b>&</b>' })!;
const m = buildBroadcastMail({ req, queueId: 'q1', personnelId: 'a1', to: 'ana@x.org', recipientName: 'Ana', senderName: 'Camille', orgName: 'AISO', now: 1000 });
assert(m.replyTo === 'd@x.org', 'reply-to is the sender');
assert(m.message.subject === 'Dress, Ana' && m.message.text.startsWith('Hello Ana'), '{name} is the only merge field');
assert(!m.message.html.includes('<b>') && m.message.html.includes('&lt;b&gt;'), 'typed text is escaped in the html');
assert(m.expireAt.getTime() === 1000 + MAIL_TTL_MS, 'the mail doc carries a time-to-live');
assert(m.memberMail.queueId === 'q1' && m.memberMail.personnelId === 'a1', 'and the ids the status writeback reads');
assert(m.to.length === 1, 'one recipient per mail: nobody sees anyone else');
assert(m.message.text.includes('\n\nFrom Camille\nAISO\n') && !/[—–]/.test(m.message.text), 'the sign-off is "From" the sender, with no dash');
// Every broadcast but one to a single player says, in one last line, why this player got it.
const base = { queueId: 'q1', personnelId: 'a1', to: 'ana@x.org', recipientName: 'Ana', senderName: 'Camille', orgName: 'AISO', now: 1000 };
const lastLine = (r: Parameters<typeof parseRequest>[0], callName?: string) => buildBroadcastMail({ ...base, req: parseRequest(r)!, callName }).message.text.split('\n').pop();
assert(m.message.text.endsWith('\n\nYou are getting this because it went to all contracted players.'), 'everyone: the last line says it went to all contracted players');
assert(lastLine({ ...ok, audience: 'section', section: ' Violin I ' }) === 'You are getting this because it went to the Violin I section.', 'a section: the line names the section');
assert(lastLine({ ...ok, audience: 'call', eventId: 'ev1' }, 'Gala, Sat, Jan 9') === 'You are getting this because it went to the players on Gala, Sat, Jan 9.', 'a call: the line names the call');
assert(!buildBroadcastMail({ ...base, req: parseRequest({ ...ok, audience: 'person', personnelId: 'a1' })! }).message.text.includes('You are getting this'), 'one player: no line');
assert(lastLine({ ...ok, audience: 'section', section: '{name}' }) === 'You are getting this because it went to the {name} section.' && audienceLine({ audience: 'call' }) === 'You are getting this because it went to the players on one call.',
  'the line is never merged ({name} is for typed text only), and a call with no name still reads');
const n = buildNudgeMail({ to: 'a@x.org', recipientName: 'Ana', orgName: 'AISO', url: 'https://h/', now: 5 });
assert(!/pay|\$/i.test(n.message.text) && n.message.text.includes('https://h/'), 'the nudge carries no message text');
assert(n.message.text.includes('A reply to this email does not reach the conversation'), 'the nudge says a reply to it reaches nobody in the thread');

/* ── the contract email (#contract-mail) ── */
const cm = buildContractMail({ to: 'a@x.org', recipientName: 'Ana', orgName: 'AISO', officeEmail: 'office@x.org', what: 'Gala, Sat, Jan 9', kind: 'ready', url: 'https://h/director', now: 9 });
assert(cm.message.subject === 'Your contract for Gala, Sat, Jan 9 is ready' && cm.message.text.includes('https://h/director') && cm.replyTo === 'office@x.org', 'ready: what it is for, the link, replies to the office');
const cu = buildContractMail({ to: 'a@x.org', recipientName: 'Ana', orgName: 'AISO', officeEmail: '', what: 'the season', kind: 'updated', url: 'https://h/director', now: 9 });
assert(cu.message.subject === 'Your contract for the season was updated' && !('replyTo' in cu), 'updated says so; no office address, no reply-to');
const cw = buildContractMail({ to: 'a@x.org', recipientName: 'Ana', orgName: 'AISO', officeEmail: 'office@x.org', what: 'Gala, Sat, Jan 9', kind: 'withdrawn', url: 'https://h/director', now: 9 });
assert(cw.message.subject === 'Your contract for Gala, Sat, Jan 9 was withdrawn' && cw.message.text.includes('Your AISO contract for Gala, Sat, Jan 9 was withdrawn. Questions: the office.')
  && cw.replyTo === 'office@x.org' && !/\d{3}|\$/.test(cw.message.text), 'withdrawn: what it was for, the office for questions, no amounts');
const sneakyC = buildContractMail({ to: 'a@x.org', recipientName: 'Ana', orgName: 'AISO', officeEmail: '', what: 'Gala', kind: 'ready', url: 'u', now: 1, termsText: 'Fee $450', baseRateCents: 45000 } as Parameters<typeof buildContractMail>[0]);
assert(!/450|\$|Fee/.test(JSON.stringify(sneakyC.message)) && cm.expireAt.getTime() === 9 + MAIL_TTL_MS, 'it takes no terms and no amounts, so it can carry neither; it carries a time-to-live');
assert(signsInMember([{ roles: ['member'], passwordSet: true }]) && !signsInMember([{ roles: ['member'] }]) && !signsInMember([{ roles: ['member', 'director'], passwordSet: true }]) && !signsInMember([]),
  'only a member entry with a password set can open the Hub, so only it is nudged or told of a contract');

/* ── words for the office: failures, the day's limit, logs ── */
const errs = ['Invalid login: 535 Authentication failed', 'getaddrinfo ENOTFOUND smtp', 'Too many messages', 'Recipient address rejected', 'Error: weird thing — happened', ''];
const said = errs.map(memberMailError);
assert(said[0].includes('not signed in') && said[3].includes('player’s card') && said[4] === 'weird thing, happened', 'each failure in the office\'s words');
assert(said.every(w => w && !/[—–]|student|director/i.test(w)), 'never a long dash, a student or a director');
assert(['Rate limit exceeded', '421 rate-limited, slow down', 'Daily sending quota exceeded', 'Too many recipients'].every(e => memberMailError(e).includes('sending limit'))
  && !memberMailError('Message rejected: separately generated content').includes('sending limit') && !memberMailError('limit on attachment size').includes('sending limit'),
  'only a rate limit, too many or a quota reads as the sending limit; "separately" or another limit does not');
assert(capResetsAt(Date.UTC(2026, 11, 11, 15), 'America/New_York') === 'today at 7:00 PM EST', 'in December the count resets at 7 PM Atlanta time, the same day');
assert(capResetsAt(Date.UTC(2026, 11, 12, 1), 'America/New_York') === 'tomorrow at 7:00 PM EST', 'after 7 PM it is tomorrow');
assert(capResetsAt(Date.UTC(2026, 6, 1, 12), 'America/New_York') === 'today at 8:00 PM EDT', 'in summer, 8 PM');
assert(dailyLimitWords(Date.UTC(2026, 11, 11, 15), 'America/New_York').includes('resets today at 7:00 PM EST') && !/tomorrow,/i.test(dailyLimitWords(0, 'UTC')), 'the refusal says when, never a bare "try tomorrow"');
assert(errCode({ code: 6, details: 'name@x.org' }) === '6' && errCode(new Error('secret')) === 'no-code' && errCode(null) === 'no-code', 'a log line gets the code and nothing else');

/* ── caps, nudge throttle, small helpers ── */
assert(withinCap(DAILY_CAP - 5, 5, DAILY_CAP) === DAILY_CAP && withinCap(DAILY_CAP - 5, 6, DAILY_CAP) === null, 'the daily cap is exact');
assert(nudgeDue(undefined, 10) && !nudgeDue(10, 11) && nudgeDue(10, 10 + 3 * 3_600_000), 'a nudge goes at most every two hours');
assert(isStaffEntry({ roles: ['director'] }) && isStaffEntry({ role: 'owner' }) && isStaffEntry({}) && !isStaffEntry({ roles: ['member'] }) && !isStaffEntry({ roles: ['assistant'] }) && !isStaffEntry(undefined), 'only Owner or Admin send');
assert(greetingName({ name: 'Ruiz, Ana' }) === 'Ana' && greetingName({ name: 'Ana Ruiz', preferredName: 'Annie' }) === 'Annie' && greetingName({ name: 'Ana Ruiz' }) === 'Ana', 'greeting name');
assert(greetingName({ name: 'Dr. Maria Lopez' }) === 'Maria' && greetingName({ name: 'Lopez, Dr. Maria' }) === 'Maria' && greetingName({ name: 'Mr Tobi Oyelaran' }) === 'Tobi',
  'a title before a name is never the greeting');
assert(greetingName({ name: 'Kowalczyk, Dominik J.' }) === 'Dominik' && greetingName({ name: 'Ruiz,Ana' }) === 'Ana', '"Last, First M." greets the first name');
assert(greetingName({ name: 'Dr. Lopez' }) === 'Lopez' && greetingName({ name: 'Dr.' }) === '' && greetingName({}) === '', 'a title alone is no name; the caller falls back');
assert(mergeName('{NAME}!', 'Ana') === 'Ana!', 'merge is case-insensitive');
assert(preview('a\n\n b '.repeat(100)).length <= 140, 'previews are short');
/* ── a player's nudge opens their own page, not the public front page ── */
assert(hubLink('https://app.example.org/') === 'https://app.example.org/director', 'a player is linked to their own page');
assert(hubLink('https://h.example/base/', 'messages') === 'https://h.example/base/director/messages', 'staff are linked to the screen, under the base path');

/* ── the office hears when a player writes or files a request ── */
const oa = buildOfficeAlertMail({ to: 'office@x.org', playerName: 'Ana <Ruiz>', kind: 'message', appName: 'AISO Hub', url: 'https://h/director/messages', now: 7 });
assert(oa.to.length === 1 && oa.to[0] === 'office@x.org', 'the alert goes to the office inbox only');
assert(oa.message.subject === 'A player wrote to the office in the AISO Hub', 'the alert says what happened');
assert(oa.message.text.includes('Ana <Ruiz>') && oa.message.text.includes('https://h/director/messages') && oa.message.text.includes('Messages'), 'it names the player and links the Messages screen');
assert(!oa.message.html.includes('<Ruiz>') && oa.message.html.includes('&lt;Ruiz&gt;'), 'the name is escaped in the html');
assert(oa.expireAt.getTime() === 7 + MAIL_TTL_MS, 'the alert carries a time-to-live');
const sneaky = buildOfficeAlertMail({ to: 'o@x.org', playerName: 'Ana', kind: 'message', appName: 'AISO Hub', url: 'https://h/', now: 1, text: 'my pay is 120', note: 'my pay is 120' } as Parameters<typeof buildOfficeAlertMail>[0]);
assert(!/120|pay/.test(JSON.stringify(sneaky.message)), 'the alert takes no message text, so it can carry none');
const ra = buildOfficeAlertMail({ to: 'office@x.org', playerName: ' ', kind: 'request', appName: 'AISO Hub', url: 'https://h/director/requests', now: 7 });
assert(/^A player sent the office a request in the AISO Hub$/.test(ra.message.subject) && ra.message.text.startsWith('A player sent') && ra.message.text.includes('Requests'), 'a request alert names Requests; no name reads "A player"');
assert(!/—/.test(oa.message.text + ra.message.text), 'no em dashes in the words');

/* ── the triggers: one office stamp per player, the reserve, the export ── */
// ONE count for the sending account's whole day (Brevo's free plan: 300, every kind together).
assert(DAILY_CAP === 300 && MAIL_LINE.invite === DAILY_CAP, 'one count, at the sending account\'s 300 a day; invitations may use all of it');
assert(MAIL_LINE.office === DAILY_CAP - INVITE_RESERVE && MAIL_LINE.broadcast === MAIL_LINE.office - OFFICE_RESERVE, 'each kind stops at its own line on it');
assert(INVITE_RESERVE >= 85 && MAIL_LINE.broadcast >= 2 * 85, 'invitations keep room for a whole roster (~85), and broadcasts for two to everyone');
assert(OFFICE_RESERVE > 0 && OFFICE_RESERVE < DAILY_CAP / 10, 'the office keeps a small slice of the day');
assert(withinCap(MAIL_LINE.broadcast, 1, MAIL_LINE.broadcast) === null && withinCap(MAIL_LINE.broadcast, 1, MAIL_LINE.office) !== null, 'past the broadcasts\' share, an alert still has room');
assert(withinCap(MAIL_LINE.office, 1, MAIL_LINE.office) === null && withinCap(MAIL_LINE.office, 1, MAIL_LINE.invite) !== null, 'past the alerts\' line, an invitation still has room');
const src = readFileSync(new URL('./memberMessages.ts', import.meta.url), 'utf8');
const take = src.slice(src.indexOf('async function takeCap'), src.indexOf('async function queueThrottled'));
assert(take.includes('withinCap(used, n, MAIL_LINE.broadcast)'), 'broadcasts and player nudges stop at their line, short of the office\'s and the invitations\' room');
const queue = src.slice(src.indexOf('async function queueThrottled'), src.indexOf('async function alertOffice'));
assert(queue.includes('db.runTransaction(') && queue.includes('tx.getAll(capRef, a.mailRef, ...(a.stampRef ? [a.stampRef] : []))') && queue.includes('nudgeDue(stamp?.get(\'at\'), a.now)')
  && /if \(queued\.exists \|\| !nudgeDue/.test(queue) && /tx\.set\(a\.mailRef, a\.mail\)/.test(queue) && !/\.create\(/.test(queue),
  'one throttled send: the stamp, the place on the count and the mail doc in one transaction, all or nothing, once per mail id');
const alert = src.slice(src.indexOf('async function alertOffice'), src.indexOf('async function refuse'));
assert(alert.includes('ORG.contactEmail') && alert.includes('officeAlerts/${personnelId}') && alert.includes(': MAIL_LINE.office, now }') && alert.includes('return queueThrottled(db, {'),
  'the office alert claims one per-player stamp and its place on the count, up to the office\'s line, through queueThrottled');
assert(!/takeCap\(|nudgedAt|runTransaction/.test(alert), 'the alert neither stops at the reserve, nor reads the player\'s nudge stamp, nor keeps a copy of the transaction');
assert(alert.includes("const sick = kind === 'sick';") && alert.includes('stampRef: sick ? null : db.doc(') && alert.includes('line: sick ? DAILY_CAP : MAIL_LINE.office'), 'a sick notice waits for no earlier alert and may use the whole day');
assert(!/m\.text|lastText|\.note\b|label/.test(alert), 'the office alert is built from no message or request text');
const memberPath = src.slice(src.indexOf("if (m.from === 'member')"), src.indexOf('if (m.contractId !== undefined) return;'));
assert(/alertOffice\(db, personnelId, /.test(memberPath) && !/nudgedAt|staffNudgedAt/.test(memberPath), "a player's message alerts through the shared stamp, never the player's nudgedAt");
const reqTrigger = src.slice(src.indexOf("export const memberRequestFiled"));
assert(reqTrigger.includes("'memberRequests/{requestId}'") && reqTrigger.includes('.onCreate(') && /alertOffice\(db, personnelId, /.test(reqTrigger), 'a new request alerts the office through the same stamp');
assert(!/collection\('memberRequests'\)|staffNudgedAt/.test(src), 'no query over requests, and no second stamp');
assert(src.includes('url: hubLink(ORG.publicUrl), now'), "the player's nudge links their own page");
const nudge = src.slice(src.indexOf("if (m.contractId !== undefined) return;"), src.indexOf("export const memberRequestFiled"));
assert(nudge.includes('signsInMember(entries.docs.map(d => d.data()))') && nudge.indexOf('signsInMember(') < nudge.indexOf('takeCap(db, 1)'),
  'a nudge goes only to a player who has set a password, checked before it takes a place on the count');
assert(src.indexOf("if (m.from === 'member')") < src.indexOf('if (m.contractId !== undefined) return;') && src.indexOf('if (m.contractId !== undefined) return;') < src.indexOf('db.doc(`mail/nudge_'),
  "Mark sent's line in the thread sends no nudge: the contract's own email tells the player");
assert(src.includes("'Only an Owner or Admin can send to players.'") && src.includes('dailyLimitWords(Date.now(), ORG.timezone)') && !/Try tomorrow/.test(src), 'the refusals in the office\'s words, with the real reset time');
assert(!/console\.(error|log|warn)\([^)]*\berr\b(?!\))/.test(src.replace(/errCode\(err\)/g, '')), 'logs carry the error code only, never the error');
const status = src.slice(src.indexOf('export const memberMailStatus'), src.indexOf('export const officeMessageSent'));
assert(status.includes('memberMailError(') && !status.includes('plainMailError') && status.includes("FieldValue.increment(1)") && status.includes('FieldValue.increment(-1)'),
  "a failed mail reads in the office's words, and the request's sent and failed counts follow each verdict");
const reach = src.slice(src.indexOf('async function reachBeyondRoster'), src.indexOf('export const memberMailSend'));
assert(reach.includes('playersCalled(contracts, call, [...evs, call])') && reach.includes('nextDoubles(db, await callWindow(db))') && reach.includes('sectionDoublers('),
  'a call reaches playersCalled over the players\' own window; a section, its extra seats on the next concert');
assert(reach.includes('callName: contractLabel({ eventIds: [call.id] }, [call])') && src.includes('callName: reach.callName })') && src.includes('greetingName') && src.includes('broadcastText(req, called(s.personnelId, s.name), reach.callName)'), "a call's email names the call in the words of its contract email");
assert(src.includes("state: 'shared', with: s.with"), 'a shared address writes its row');
const cmT = src.slice(src.indexOf('export const memberContractMail'));
assert(cmT.includes("'contracts/{contractId}'") && cmT.includes('.onWrite(') && cmT.includes('contractNotice(change.before.data(), change.after.data())')
  && cmT.includes('signsInMember(') && cmT.includes('playerEnded(person)') && cmT.includes('contractLabel(c, events)'),
  'the contract email: only on a notice, only to a player who signs in and is still on the roster');
assert(cmT.includes('mail/contract_${contractId}_${change.after.updateTime.toMillis()}') && cmT.includes('stampRef: db.doc(`contractMail/${contractId}`)')
  && cmT.includes('mail, line: MAIL_LINE.broadcast, now,') && cmT.includes('await queueThrottled(db, {') && !/runTransaction|\.create\(/.test(cmT),
  'one mail per change at a stable id, its claim, its place at the broadcasts\' line and the mail through queueThrottled, at most every two hours a contract');
assert(/a second\s+\* change inside those two hours, a withdrawal included, sends NO email/.test(src) && /the player's page always shows the contract as\s+\* it stands now/.test(src),
  'the two-hour quiet is written down where it is kept: a second change sends nothing, and the page shows the contract as it is');
// A sheet pass never mails: sheetPush stamps every contract it writes, and contractNotice reads the stamp.
assert(/batch\.update\(ref, \{ \.\.\.data, \.\.\.by, mailQuietAt: by\.updatedAt \}\)/.test(readFileSync(new URL('./sheetPush.ts', import.meta.url), 'utf8')),
  'every contract a sheet pass updates is stamped mailQuietAt with its own time');
const um = readFileSync(new URL('../../src/director/hooks/useContracts.ts', import.meta.url), 'utf8');
assert(/\.\.\.\(opts\.quiet \? \{ mailQuietAt: s\.updatedAt \} : \{\}\)/.test(um), 'the Hub\'s own quiet write stamps its own time');
const pm = readFileSync(new URL('../../src/director/personnel/PersonnelManager.tsx', import.meta.url), 'utf8');
assert(/withDoubling\(k\.lineItems, d\.n, '', 0\) \}, \{ quiet: true \}\)/.test(pm) && (pm.match(/quiet: true/g) ?? []).length === 1,
  'the automatic doubling write is quiet, and it is the only one: every other contract write on the screen is a person\'s');
assert(!/termsText|baseRateCents|lineItems|amountCents/.test(cmT), 'the trigger reads no terms and no amounts');
assert(/export \{[^}]*\bmemberRequestFiled\b[^}]*\} from '\.\/memberMessages\.ts'/.test(readFileSync(new URL('./personnelIndex.ts', import.meta.url), 'utf8')), 'the request trigger is exported, so the AISO deploy ships it');
assert(/export \{[^}]*\bmemberContractMail\b[^}]*\} from '\.\/memberMessages\.ts'/.test(readFileSync(new URL('./personnelIndex.ts', import.meta.url), 'utf8')), 'and so is the contract email');
// Send later (#send-later): the press sends nothing for a message with a time;
// the minute's sweep claims it in a transaction (a Cancel deletes the same doc,
// so it is cancelled or sent, never both) and sends it through the one
// delivery, which takes the day's count when it goes out.
const press = src.slice(src.indexOf('export const memberMailSend'), src.indexOf('async function deliver('));
assert(/if \(snap\.get\('sendAt'\) !== undefined\) return;\s*await deliver\(/.test(press), 'the press leaves a message with a send time to the sweep');
const sweep = src.slice(src.indexOf('export async function sendDue('), src.indexOf('export const memberMailStatus'));
assert(sweep.includes(".where('sendAt', '<=', now).where('sendAt', '>', now - SEND_LATE_LIMIT_MS)") && sweep.includes('db.runTransaction(')
  && /cur\.get\('status'\) !== undefined\) return null;\s*tx\.update\(d\.ref, \{ status: 'sending' \}\)/.test(sweep) && sweep.includes('await deliver(db, d.ref, d.id, claimed)'),
  'the sweep claims each due message once, in a transaction, and sends it through the same delivery');
assert(sweep.includes("pubsub\n  .schedule('every 1 minutes')") || /\.pubsub\s*\.schedule\('every 1 minutes'\)/.test(sweep), 'every minute');
assert(/runWith\(\{ maxInstances: 1, timeoutSeconds: 300 \}\)/.test(sweep), 'one sweep at a time');
// A scheduled function in a deploy fails every function unless Cloud Scheduler
// is on in the project (#385), so the sweep is exported only under the org's
// switch, and is undefined (skipped by the functions loader) without it.
assert(/export const memberMailScheduled = \(ORG\.features as \{ sendLater\?: boolean \}\)\.sendLater === true\s*\?\s*runWith\(/.test(sweep) && /\}\)\s*: undefined;/.test(sweep),
  'the sweep exists only where features.sendLater is on');
assert(SEND_LATE_LIMIT_MS === 86_400_000 && SEND_AHEAD_MAX_MS === 366 * 86_400_000, 'a day late is too late; a year (and a day) ahead is the furthest');
assert(readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8').includes('d.sendAt <= request.time.toMillis() + 31622400000'), 'the rules hold the same year ahead');
assert(/export \{[^}]*\bmemberMailScheduled\b[^}]*\} from '\.\/memberMessages\.ts'/.test(readFileSync(new URL('./personnelIndex.ts', import.meta.url), 'utf8')), 'the sweep is exported, so the AISO deploy ships it');
/* ── nobody is emailed without a tick (#email-opt-in) ── */
assert([undefined, null, {}, { email: false }, { email: 'true' }, { email: 1 }].every(d => !asksEmail(d as { email?: unknown })) && asksEmail({ email: true }), 'only email: true asks for an email');
assert(parseRequest(ok)?.email === false && parseRequest({ ...ok, email: 'yes' })?.email === false && parseRequest({ ...ok, email: true })?.email === true, 'a request with no tick is read as no email');
assert(parseRequest({ ...ok, postId: 'a/b' }) === null && parseRequest({ ...ok, postId: 'p1' })?.postId === 'p1', "an announcement's email names its post by id");
assert(broadcastText(parseRequest({ ...ok, subject: 'Dress, {name}', body: ' Hello {name}. ' })!, 'Ana') === 'Dress, Ana\n\nHello Ana.\n\nYou are getting this because it went to all contracted players.', "the thread holds the subject, the text and who else got it");
assert(![OLD_COPY_WORDS, NOT_TICKED_WORDS, pingLimitWords(0, 'America/New_York')].some(w => /[—–]/.test(w) || !/[Nn]obody was emailed/.test(w)), 'each refusal says nobody was emailed');
const del = src.slice(src.indexOf('async function deliver('), src.indexOf('export async function sendDue('));
assert(del.includes("if (typeof raw.email !== 'boolean' && (raw.sendAt === undefined || queueId.startsWith('ann_'))) { await refuse(ref, OLD_COPY_WORDS); return; }")
  && del.includes('const wantsMail = req.email && plan.send.length > 0;') && del.includes('const mails = wantsMail && await takeCap(db, plan.send.length);')
  && del.indexOf('if (!mails) return;') > 0 && del.indexOf('if (!mails) return;') < del.indexOf('db.doc(`mail/${queueId}_'), 'a message to players writes no mail without the tick, and an old copy is refused');
const oms = src.slice(src.indexOf('export const officeMessageSent'), src.indexOf('export const memberRequestFiled'));
assert(oms.indexOf('if (m.broadcastId !== undefined)') < oms.indexOf('if (!asksEmail(m)) return;') && oms.indexOf('if (!asksEmail(m)) return;') > 0 && oms.indexOf('if (!asksEmail(m)) return;') < oms.indexOf('alertOffice(')
  && oms.indexOf('alertOffice(') < oms.indexOf('buildNudgeMail('), 'a thread message asks for the tick before either email');
assert(reqTrigger.indexOf('if (!sick && !asksEmail(snap.data())) return;') > 0 && reqTrigger.indexOf('if (!sick && !asksEmail(snap.data())) return;') < reqTrigger.indexOf('alertOffice('), "so does a player's request, a sick notice aside");
/* ── the one exception: a sick notice emails the office with no tick (#sick-notice) ── */
assert(reqTrigger.includes('const sick = isSickNotice(snap.data());') && isSickNotice({ kind: 'sick' }) && isSickNotice({ kind: 'sick', email: false } as { kind?: unknown })
  && [undefined, null, {}, { kind: 'other', note: 'I am sick' }, { kind: 'part', sick: true }, { kind: 'Sick' }].every(d => !isSickNotice(d as { kind?: unknown })), 'only the stored kind makes a sick notice: no flag, and no word in the text');
assert((src.match(/isSickNotice\(/g) ?? []).length === 1, 'nothing but a filed request is read as a sick notice');
const sk = buildOfficeAlertMail({ to: 'o@x.org', playerName: 'Ana', kind: 'sick', appName: 'AISO Hub', url: 'https://h/director/requests', now: 7, call: 'Dress, Sat, Jan 2', note: 'fever' } as Parameters<typeof buildOfficeAlertMail>[0]);
assert(sk.message.subject === 'A player sent a sick notice in the AISO Hub' && /^Ana sent a sick notice/.test(sk.message.text) && sk.message.text.includes('For: Dress, Sat, Jan 2') && sk.message.text.includes('Requests') && !/fever|—/.test(JSON.stringify(sk.message)), 'who, what it is, which call and a link, never what they wrote');
assert(!/For:|undefined/.test(buildOfficeAlertMail({ to: 'o@x.org', playerName: 'Ana', kind: 'sick', appName: 'H', url: 'https://h/', now: 7 }).message.text), 'no call named, no line for it');
console.log('memberMail self-check: all pass');
