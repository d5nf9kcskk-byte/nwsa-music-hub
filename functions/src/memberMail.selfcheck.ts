/**
 * Pins the broadcast rules (#messages). Run:
 *   node --experimental-strip-types functions/src/memberMail.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import {
  BODY_MAX, DAILY_CAP, INVITE_RESERVE, MAIL_LINE, MAIL_TTL_MS, OFFICE_RESERVE, MAX_RECIPIENTS, SUBJECT_MAX, buildBroadcastMail, buildNudgeMail, buildOfficeAlertMail, greetingName,
  hubLink, isStaffEntry, mergeName, nudgeDue, parseRequest, planRecipients, preview, withinCap,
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
assert(all.skipped.length === 1 && all.skipped[0].personnelId === 'c3' && all.skipped[0].state === 'no-address', 'a player with no address is named, not dropped');
assert(planRecipients({ audience: 'section', section: ' cello ' }, people, emailOf).send.map(s => s.personnelId).join() === 'b2', 'a section is Contracted players of that section, any case; SubList and Inactive are not');
assert(planRecipients({ audience: 'person', personnelId: 'd4' }, people, emailOf).send.length === 1, 'one named SubList player can be written to');
assert(planRecipients({ audience: 'person', personnelId: 'e5' }, people, emailOf).send.length === 0, 'an Inactive player never is');
assert(planRecipients({ audience: 'person', personnelId: 'zz' }, people, emailOf).send.length === 0, 'nor anyone not on the roster');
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
const n = buildNudgeMail({ to: 'a@x.org', recipientName: 'Ana', orgName: 'AISO', url: 'https://h/', now: 5 });
assert(!/pay|\$/i.test(n.message.text) && n.message.text.includes('https://h/'), 'the nudge carries no message text');

/* ── caps, nudge throttle, small helpers ── */
assert(withinCap(DAILY_CAP - 5, 5, DAILY_CAP) === DAILY_CAP && withinCap(DAILY_CAP - 5, 6, DAILY_CAP) === null, 'the daily cap is exact');
assert(nudgeDue(undefined, 10) && !nudgeDue(10, 11) && nudgeDue(10, 10 + 3 * 3_600_000), 'a nudge goes at most every two hours');
assert(isStaffEntry({ roles: ['director'] }) && isStaffEntry({ role: 'owner' }) && isStaffEntry({}) && !isStaffEntry({ roles: ['member'] }) && !isStaffEntry({ roles: ['assistant'] }) && !isStaffEntry(undefined), 'only Owner or Director send');
assert(greetingName({ name: 'Ruiz, Ana' }) === 'Ana' && greetingName({ name: 'Ana Ruiz', preferredName: 'Annie' }) === 'Annie' && greetingName({ name: 'Ana Ruiz' }) === 'Ana', 'greeting name');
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
const take = src.slice(src.indexOf('async function takeCap'), src.indexOf('async function alertOffice'));
assert(take.includes('withinCap(used, n, MAIL_LINE.broadcast)'), 'broadcasts and player nudges stop at their line, short of the office\'s and the invitations\' room');
const alert = src.slice(src.indexOf('async function alertOffice'), src.indexOf('async function refuse'));
assert(alert.includes('ORG.contactEmail') && alert.includes('db.runTransaction(') && alert.includes('officeAlerts/${personnelId}') && alert.includes('withinCap(used, 1, MAIL_LINE.office)') && alert.includes('nudgeDue(stamp.get('),
  'the office alert claims one per-player stamp and its place on the count, up to the office\'s line, in one transaction');
assert(!/takeCap\(|nudgedAt/.test(alert), 'the alert neither stops at the reserve nor reads the player\'s nudge stamp');
const inTx = alert.slice(alert.indexOf('db.runTransaction('));
assert(/tx\.get\(mailRef\)/.test(inTx) && /tx\.set\(mailRef, mail\)/.test(inTx) && !/\.create\(/.test(alert),
  'the mail doc is written in the same transaction as the stamp and the cap: all or nothing');
assert(!/m\.text|lastText|\.note\b|label/.test(alert), 'the office alert is built from no message or request text');
const memberPath = src.slice(src.indexOf("if (m.from === 'member')"), src.indexOf("if (!nudgeDue(thread?.nudgedAt"));
assert(/alertOffice\(db, personnelId, /.test(memberPath) && !/nudgedAt|staffNudgedAt/.test(memberPath), "a player's message alerts through the shared stamp, never the player's nudgedAt");
const reqTrigger = src.slice(src.indexOf("export const memberRequestFiled"));
assert(reqTrigger.includes("'memberRequests/{requestId}'") && reqTrigger.includes('.onCreate(') && /alertOffice\(db, personnelId, /.test(reqTrigger), 'a new request alerts the office through the same stamp');
assert(!/collection\('memberRequests'\)|staffNudgedAt/.test(src), 'no query over requests, and no second stamp');
assert(src.includes('url: hubLink(ORG.publicUrl), now'), "the player's nudge links their own page");
assert(/export \{[^}]*\bmemberRequestFiled\b[^}]*\} from '\.\/memberMessages\.ts'/.test(readFileSync(new URL('./personnelIndex.ts', import.meta.url), 'utf8')), 'the request trigger is exported, so the AISO deploy ships it');
console.log('memberMail self-check: all pass');
