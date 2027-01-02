/**
 * npx tsx --import ./scripts/vite-defines-shim.mjs src/shared/history.selfcheck.ts
 *
 * The history (#history) has no gaps by itself: this fails when somebody adds
 * a collection nobody decided about, a way to save that carries no name, or a
 * print that says nothing, and when a row would keep what it must not.
 * history.emulator-check.mjs proves the same on the real rules and functions.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Firestore } from 'firebase-admin/firestore';
import { stampWrites } from '../../functions/src/history.ts';
import { DID_KIND, IGNORED, KEEP_DAYS, RECORDED, SCHOOL, eventLabel, folded, isRecorded, keyOf, partsSaid, rowOf, sentence, tag, tagsOf, whoWords, withoutRenewals, worthALine, type HistoryRow } from './history.ts';

const root = new URL('../../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8');
const bare = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const files = (dir: string) => readdirSync(new URL(dir, root), { recursive: true, encoding: 'utf8' })
  .filter(f => /\.tsx?$/.test(f) && !/selfcheck|\.test\./.test(f)).map(f => dir + f);
// functions/src/reader*.ts is the standalone reader's own project.
const src = files('src/'), fns = files('functions/src/').filter(f => !/\/reader[A-Z]/.test(f));

/* ── Every collection is decided ── */
const lists = [Object.keys(RECORDED), Object.keys(IGNORED), SCHOOL];
const known = new Set(lists.flat());
assert.equal(known.size, lists.flat().length, 'a collection is in one list only');
const undecided = (keys: Iterable<string>) => [...new Set(keys)].filter(k => !known.has(k) && ![...known].some(x => x.startsWith(`${k}/`) || (!k.includes('/') && x.endsWith(`/${k}`))));

/** The collections a rules file opens, nested matches joined. */
function ruled(text: string): string[] {
  const out: string[] = [], stack: { path: string; depth: number }[] = [];
  let depth = 0;
  for (const m of bare(text).matchAll(/match\s+((?:\/[^\s/{}]+|\/\{[^}]*\})+)\s*\{|[{}]/g)) {
    if (m[0] === '{') depth++;
    else if (m[0] === '}') { depth--; if (stack.at(-1)?.depth === depth) stack.pop(); }
    else {
      const path = (stack.at(-1)?.path ?? '') + m[1].replace('/databases/{database}/documents', '');
      stack.push({ path, depth: depth++ });
      if (path && !path.includes('=**')) out.push(keyOf(path.slice(1)));
    }
  }
  return out;
}
const inRules = ruled(read('firestore.aiso.rules'));
assert.ok(inRules.length > 70 && inRules.includes('threads/messages') && inRules.includes('markings/parts/pages'), `the rules were read (${inRules.length})`);
assert.deepEqual(undecided(inRules), [], 'firestore.aiso.rules opens a collection src/shared/history.ts has no answer for: put it in RECORDED, or in IGNORED with the reason');
const named = [...src, ...fns].flatMap(f => [...bare(read(f)).matchAll(/\b(?:collection|doc)\(\s*(?:[\w.!]+,\s*)?(['"`])([a-zA-Z][^'"`]*)\1/g)]
  .map(m => keyOf(m[2].replace(/\$\{[^}]*\}/g, 'x'))).filter(k => /^[a-zA-Z/]+$/.test(k)));
assert.ok(new Set(named).size > 60, 'the code was read');
assert.deepEqual(undecided(named), [], 'the code names a collection src/shared/history.ts has no answer for');
// The triggers see two collections deep (functions/src/historyTriggers.ts).
assert.deepEqual([...inRules, ...Object.keys(RECORDED)].filter(k => k.split('/').length > 2 && !(k in IGNORED)), [], 'a recorded collection is deeper than the triggers reach');
assert.ok(Object.values(IGNORED).every(w => w.length > 8), 'every exception says why');

/* ── No save without a name ── */
const config = read('vite.config.ts');
assert.ok(/historyStamp\.ts/.test(config), 'vite.config.ts gives a personnel build the signing copy of firebase/firestore');
assert.deepEqual(src.filter(f => f !== 'src/director/historyStamp.ts' && /from ['"](@firebase\/firestore|firebase\/firestore\/[^'"]+|@firebase\/firestore\/[^'"]+)['"]/.test(bare(read(f)))), [], 'a file goes around the signing copy of firebase/firestore');
assert.deepEqual(src.filter(f => /firestore\.googleapis\.com\/v1\/|documents:(commit|batchWrite)/.test(bare(read(f)))), [], 'a file saves over the web address, with no name');
assert.ok(stampWrites(new Firestore({ projectId: 'demo-x' }) as never), 'the Admin SDK no longer has the one place saves pass (WriteBatch._commit): the functions\' own saves would carry no name');
{
  const b = new Firestore({ projectId: 'demo-x' }).batch() as unknown as { _ops: { docPath: string; op: () => { delete?: string } }[]; delete(r: unknown): unknown };
  b.delete(new Firestore({ projectId: 'demo-x' }).doc('contracts/c'));
  assert.ok(b._ops[0].docPath === 'contracts/c' && b._ops[0].op().delete, 'a batch no longer lists its saves as stampWrites reads them');
}
assert.deepEqual(fns.filter(f => /\.bulkWriter\(/.test(bare(read(f)))), [], 'a bulk writer is not one commit: its saves carry no name (stampWrites)');
const index = bare(read('functions/src/personnelIndex.ts'));
assert.ok(/export\s*\{\s*historyTop\s*,\s*historySub\s*\}/.test(index), 'the personnel functions carry both triggers');
assert.ok(!/history(Top|Sub|Triggers)/.test(read('functions/src/index.ts')), 'the school\'s functions do not');

/* ── What changes no record ── */
assert.ok(/if \(__ORG_PERSONNEL__\) watchOut\(\);/.test(read('src/director/components/AuthGate.tsx')), 'the app listens for prints, files, copies and shares');
assert.ok(/<ScreenOpened name=/.test(read('src/director/DirectorApp.tsx')), 'every screen says it was opened');
// The page's own print is heard as `beforeprint`; another window's or frame's is not.
const quiet = src.filter(f => { const t = bare(read(f)); return /(?<!window)\??\.print\(\)/.test(t) && !/hub:print/.test(t); });
assert.deepEqual(quiet, [], 'a print from another window or frame says nothing: dispatch hub:print beside it (src/shared/printPopup.ts)');
const slugs = new Set(src.flatMap(f => [...bare(read(f)).matchAll(f.endsWith('/historyOut.ts') ? /\b(?:recordActivity|say)\('([a-z.-]+)'/g : /(?:(?:recordActivity|useOpened)\(|<RecordOpened action=)['"]([a-z.-]+)['"]/g)].map(m => m[1])));
assert.ok(slugs.size > 12);
const did = (slug: string, detail?: string) => sentence({ by: 'person', act: 'did', kind: DID_KIND(slug), col: 'activityLog', doc: 'activityLog/x', did: slug, detail });
assert.deepEqual([...slugs].filter(s => did(s).startsWith('did something')), [], 'an action with no words of its own (DID in src/shared/history.ts)');

// recordActivity drops '<screen>.view' there, since ScreenOpened says it: nothing else may end so.
assert.deepEqual([...slugs].filter(s => s.endsWith('.view') && !['schedule.view', 'roster.view'].includes(s)), [], 'an action ending in .view is never recorded on a personnel build');
// On a player's own page the name is not kept, and the sentence still says what was done.
const out = read('src/director/historyOut.ts'), note = /'(\(a player[^']*)'/.exec(out)![1].replace('\\u2019', '\u2019');
assert.equal(did('share', note), 'saved or sent something from their own page (what it was is not kept)');
assert.deepEqual([...bare(out).matchAll(/\bsay\('([a-z.-]+)'/g)].map(m => m[1]).filter(s => !/from their own page/.test(did(s, note)) || did(s, note).startsWith('did something')), [], 'a player\'s act with no words of its own (DID_OWN)');

/* ── What the list leaves out, and what it says once ── */
const alerts = (act: 'create' | 'delete', at: number, email = 'a@example.org') => ({ col: 'pushSubscriptions', act, at, email });
assert.deepEqual(withoutRenewals([alerts('create', 10_400), { ...alerts('delete', 10_200), col: 'events' }, alerts('delete', 10_000)]).map(r => r.col), ['events'], 'alerts a device renewed by itself are not shown');
assert.equal(withoutRenewals([alerts('create', 90_000), alerts('delete', 10_000)]).length, 2, 'off, and on again later, is a person');
assert.equal(withoutRenewals([alerts('delete', 10_400), alerts('create', 10_000)]).length, 2, 'so is on, then off');
assert.equal(withoutRenewals([alerts('create', 10_400, 'b@example.org'), alerts('delete', 10_000)]).length, 2, 'and two people are two');
const sent = (at: number, name = 'Sam'): HistoryRow & { at: number } => ({ by: 'person', name, act: 'did', kind: 'out', col: 'activityLog', doc: `activityLog/${at}`, did: 'share', detail: note, at });
assert.deepEqual(folded([sent(5), sent(4), sent(3, 'Ana'), sent(2), sent(1)]).map(r => [r.name, r.since, r.at, r.times]), [['Sam', 4, 5, 2], ['Ana', undefined, 3, undefined], ['Sam', 1, 2, 2]], 'the same thing over and over is one line');

/* ── What a row keeps, and what it never does ── */
const zone = 'America/New_York';
const names: Record<string, string> = { 'personnel/p': 'Example, Sam', 'events/e': eventLabel({ type: 'Rehearsal', date: '2027-01-02', startTime: '19:00' })! };
const row = (path: string, before?: object, after?: object) => rowOf(path, before as never, after as never, p => names[p], zone) as HistoryRow | null;
const text = (r: HistoryRow | null) => JSON.stringify(r);
const mark = { personnelId: 'p', eventId: 'e', status: 'Excused', updatedBy: 'Office' };
const made = row('serviceAttendance/e__p', undefined, mark)!, cleared = row('serviceAttendance/e__p', mark)!;
assert.equal(sentence(made), 'marked Sam Example Excused, Rehearsal, Sat, Jan 2, 2027, 7:00 PM');
assert.equal(sentence(cleared), 'cleared Sam Example\'s Excused mark, Rehearsal, Sat, Jan 2, 2027, 7:00 PM');
assert.deepEqual(cleared.changes?.find(c => c.f === 'status'), { f: 'status', was: 'Excused', now: '' });
for (const t of [tag.player('p'), tag.kind('roll'), tag.doc('events/e'), tag.done]) assert.ok(tagsOf({ ...cleared, by: 'person' }).includes(t), `a roll mark is found by ${t}`);
const paid = row('payments/x', undefined, { personnelId: 'p', contractId: 'c', amountCents: 123456 })!;
assert.ok(sentence(paid).includes('$1,234.56') && tagsOf({ ...paid, by: 'person' }).includes(tag.doc('contracts/c')), 'a payment is in its contract\'s history');
const secret = (r: HistoryRow | null, ...words: string[]) => words.forEach(w => assert.ok(!text(r).includes(w), `a row keeps "${w}"`));
secret(row('threads/p/messages/m', undefined, { from: 'office', text: 'a private word', at: 1 }), 'private word');
secret(row('memberRequests/r', undefined, { personnelId: 'p', kind: 'sick', text: 'the flu', status: 'pending' }), 'the flu');
secret(row('memberMailQueue/q', undefined, { audience: 'all', subject: 'private subject', body: 'private body' }), 'private subject', 'private body');
secret(row('personnelContacts/p', { payHandle: '@old', address: '1 Elm' }, { payHandle: '@new', address: '2 Oak', emergencyName: 'Aunt' }), '@old', '@new', 'Elm', 'Oak', 'Aunt');
secret(row('passwordSetup/abcdef0123', undefined, { email: 'a@example.org', tokenHash: 'abcdef0123', uid: 'u1' }), 'abcdef0123', 'u1');
secret(row('directors/a@example.org', undefined, { roles: ['member'], googleSub: '998877', boundUid: 'uid123' }), '998877', 'uid123');
secret(row('sectionLinks/l', undefined, { section: 'Flute', url: 'https://chat.example/join' }), 'chat.example');
secret(row('documents/d', undefined, { title: 'D', url: 'https://x.example/f?alt=media&token=opensesame' }), 'opensesame');
assert.equal(text(row('somethingNew/x', undefined, { a: 'value' }))?.includes('value'), false, 'a collection nobody decided about keeps no values');
assert.equal(row('events/e', { title: 'A', equipment: { tally: 1 } }, { title: 'A', equipment: { tally: 2 } }), null, 'the Hub\'s own counters are not history');
// What is drawn under the sentence: no field the reader has no use for, and a posted part by its name.
const drawn = (r: HistoryRow | null) => worthALine(r!).map(c => c.f);
assert.deepEqual(drawn(row('threads/p/messages/m', undefined, { from: 'office', text: 'x', at: 1, byName: 'Sam' })), [], 'a new message is said by its sentence');
assert.deepEqual(drawn(row('pushSubscriptions/s', undefined, { personnelId: 'p', lang: 'en', scope: '/' })), ['personnelId'], 'and so is a new device');
assert.deepEqual(drawn(row('personnelContacts/p', { address: '1 Elm' }, { address: '2 Oak' })), ['address'], 'a private field that changed is still named');
assert.equal(row('memberMailQueue/q', { audience: 'all' }, { audience: 'all', processedAt: 1, expireAt: 2 }), null, 'the Hub\'s own stamps on a message are not history');
const posted = { label: 'Flute 1 (bowed)', role: 'part', path: 'a/b.pdf', sha256: 'x', changedAt: Date.parse('2026-12-30T15:00:00Z'), rights: { c: 'owned', holder: 'A Library, Inc.' } };
assert.equal(row('repertoire/r', { title: 'T', memberParts: [] }, { title: 'T', memberParts: [posted, { label: 'Score', role: 'score', path: 'a/s.pdf' }] })!.changes![0].now, 'Flute 1 (bowed) (Dec 30, 2026, 10:00 AM), Score');
assert.equal(partsSaid('changed at Dec 30, 2026, 10:00 AM; label Flute 1 (bowed); rights c owned; holder A Library, Inc.; role part, label Score; role score, changed at Dec 30, 2026, 10:00 AM; label Oboe 2; rights c ow (and 1,204 more letters, not kept here)'),
  'Flute 1 (bowed) (Dec 30, 2026, 10:00 AM), Score, Oboe 2 (Dec 30, 2026, 10:00 AM) (and 1,204 more letters, not kept here)', 'and so is one on an older row');
assert.ok(isRecorded('contracts/c') && !isRecorded('markings/p/parts/x/pages/1') && !isRecorded('history/h'));
assert.ok(row('repertoire/x', undefined, { title: 'x'.repeat(5000), ...Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`f${i}`, 'y'])) })!.more! > 0, 'one row stays small');
assert.deepEqual((['person', 'hub', 'sheet', 'cleanup', 'unknown'] as const).map(by => whoWords({ by, name: 'Sam' })), ['Sam', 'The Hub, by itself', 'The Google Sheet', 'The after-concert cleanup', 'No name came with this']);

/* ── Found, and let go ── */
const idx = JSON.parse(read('firestore.aiso.indexes.json')) as { fieldOverrides: { collectionGroup: string; fieldPath: string; ttl?: boolean }[] };
assert.ok(!/where\((?!by,)|orderBy\((?!by,)/.test(bare(read('src/director/history/useHistory.ts'))), 'the screen asks by one field only: two would need an index deployed first, and an emulator never says so');
assert.ok(idx.fieldOverrides.some(f => f.collectionGroup === 'history' && f.fieldPath === 'expireAt' && f.ttl), 'a row goes by itself');
assert.ok(read('src/public/PlayerPrivacy.tsx').includes(`Each line of that history is deleted after ${KEEP_DAYS} days`));
console.log('history self-check: ok');
