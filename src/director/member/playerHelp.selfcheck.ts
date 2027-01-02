/**
 * Self-check for help to players unsure of the technology (#tech-averse).
 * Run: node --experimental-strip-types src/director/member/playerHelp.selfcheck.ts
 *
 * Pins: every tour step points at something the page has, the tour's last
 * word names Help and Help is in the menu, the text size choice reaches the
 * page's unit, the password step is one box and step two is one tap, a person
 * and paper are offered, and the invitation reads as three steps with the
 * paper reply and a link drawn as a button. For the office: a player's card
 * prints their calls (the page's own calls rule), says how to print their
 * music and contract, and dials their phone.
 */
import { readFileSync } from 'node:fs';
import { TOUR_DONE, TOUR_STEPS, PAPER_LINE, A_PERSON, PASSWORD_SAVED, PASSWORD_SET_RELOADED, welcomeLine } from './helpWords.ts';
import { TEXT_SIZES, TEXT_SIZE_KEY, keepPlace, readTextSize } from './textSizeStore.ts';
import { paperCalls, telHref } from '../personnel/paperCalls.ts';
import type { CalendarEvent, Contract } from '../types.ts';

let failed = 0;
function check(ok: unknown, what: string) {
  if (ok) console.log(`ok   ${what}`);
  else { failed++; console.error(`FAIL ${what}`); }
}
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const app = read('./MemberApp.tsx');
const tour = read('./PlayerTour.tsx');
const help = read('./PlayerHelp.tsx');
const size = read('./TextSize.tsx');
const scale = read('./memberScale.css');
const sheet = read('./playerHelp.css');
const signIn = read('../components/MemberSignIn.tsx');
const mail = read('../../../functions/src/passwordSetup.ts');

// ── The tour points at the page as it is ──
for (const s of TOUR_STEPS) {
  const id = s.target.startsWith('#') ? s.target.slice(1) : '';
  const found = id ? new RegExp(`id="${id}"`).test(app + read('../office/MemberMessages.tsx'))
    : s.target === '.dir-member-aa' && /className="dir-header-icon-btn dir-member-aa"/.test(size) && /<TextSizeButton \/>/.test(app);
  check(found, `the tour step "${s.title}" points at something the page draws (${s.target})`);
}
check(TOUR_STEPS.map(s => s.target).join() === '#m-next,#m-parts,#m-pay,#m-office,.dir-member-aa', 'the tour goes rehearsal, music, contract, Messages, then bigger words');
// A step outlines the whole panel its heading names. #m-pay is a group heading
// that sits BEFORE its section, so closest('section') alone lit only the heading.
for (const s of TOUR_STEPS.filter(t => t.target.startsWith('#'))) {
  const id = s.target.slice(1);
  check(new RegExp(`<section[^>]*aria-labelledby="${id}"`).test(app + read('../office/MemberMessages.tsx')), `a section is labelled by ${s.target}, so the step outlines the panel`);
}
check(/section\[aria-labelledby="\$\{CSS\.escape\(el\.id\)\}"\]`\) : null\)\s*\?\? el\.closest<HTMLElement>\('section'\)\s*\?\? el;/.test(tour),
  'the tour lights the section a heading labels first, then the section around it, then the element (Aa)');
check(/\(target\.contains\(el\) \? target : el\)\.scrollIntoView\(/.test(tour), 'a heading that sits above its panel is scrolled into view with it, not under the menu strip');
check(/tap Help in the menu/.test(TOUR_DONE) && /\{ id: 'm-help', label: 'Help', Icon: LifeBuoy, on: true(?:, group: 'Help')? \}/.test(app) && /<h2 id="m-help">/.test(help),
  'the tour says where to find it again, and Help is in the menu and on the page');
check(/Nothing is sent or signed until you tap a button that says so/.test(TOUR_DONE), 'the tour ends on reassurance');
check(/setSteps\(TOUR_STEPS\.filter\(s => document\.querySelector\(s\.target\)\)\)/.test(tour), 'a step whose section is not on the page (Player view) is left out, never pointed at nothing');
check(/position: sticky; bottom: calc\(12px \+ env\(safe-area-inset-bottom\)\)/.test(sheet) && !/position: fixed/.test(sheet),
  'the tour sits at the foot of the screen by sticky, never fixed (the glass would trap a fixed box)');
check(/\{settled && tour\.intro\}/.test(app) && /\{tour\.dock\}/.test(app) && app.indexOf('{tour.dock}') > app.indexOf('<PlayerHelp '),
  'the greeting leads the page and the tour sits at its end, after Help');
check(welcomeLine('Ana') === 'Welcome, Ana. This is your own page for your calls, your music and your contract.' && welcomeLine('').startsWith('Welcome. '),
  'the welcome greets by first name when known');
check(/const tour = usePlayerTour\(welcome, name \? firstName\(name\) : ''\);/.test(app), 'the greeting is offered on the device\'s first visit only');

// ── Text size ──
check(TEXT_SIZE_KEY === 'hub.member.textSize' && readTextSize() === 'normal', 'the size is kept per device and reads Normal when nothing is kept');
check(TEXT_SIZES.map(s => `${s.id}:${s.zoom}`).join() === 'normal:1,larger:1.2,largest:1.4', 'three sizes: Normal, Larger, Largest');
for (const s of TEXT_SIZES.filter(t => t.zoom !== 1)) {
  check(scale.includes(`:root[data-m-size="${s.id}"] { --m-zoom: ${s.zoom}; }`), `memberScale.css carries ${s.label}`);
}
check(/--m-rem: calc\(1rem \* var\(--m-zoom, 1\)\);/.test(scale) && /--m-rem: calc\(1rem \* 16 \/ 17 \* var\(--m-zoom, 1\)\);/.test(scale),
  'the choice multiplies the page\'s unit, on an iPhone too, so the phone\'s own Larger Text still counts');
check(/<TextSizeChoice \/>/.test(signIn) && /<TextSizeButton \/>/.test(app) && /<TextSizeChoice label="Make the words bigger" \/>/.test(help),
  'the choice is on the sign-in screen, in the page\'s header (Aa) and under Help');
check(/aria-pressed=\{size === s\.id\}/.test(size) && /aria-label="Text size"/.test(size), 'a screen reader hears the choice and which one is on');
// Found walking the page at Largest (Dec 19): each fix keeps a bigger size readable.
{
  const css = read('./member.css');
  check(/@media \(max-width: 599px\) \{\s*\.dir-member \.contract-comp tr \{ display: flex; flex-wrap: wrap;/.test(css) && /\.dir-member \.contract-comp td:first-child \{ flex: 1 0 100%;/.test(css),
    'on a phone each pay line\'s label takes its own row, so the money stays inside the panel at Largest');
  check(/\.dir-member-nav a \{ white-space: normal; padding-block: 6px; \}\s*\.dir-member-nav a svg \{ flex: none; \}/.test(css),
    'in the rail a long label wraps and its icon keeps its size');
  check(/const keepTimes = \(s: string\) => s\.replace\(\/ \(\[AP\]M\\b\|\[ap\]\\\.m\\\.\)\/g, '\\u00a0\$1'\)\.replace\(\/\\b\(Call\|Starts\) \(\?=\\d\)\/g, '\$1\\u00a0'\)\.replace\(\/\(\\d\) min\\b\/g, '\$1\\u00a0min'\)\.replace\(\/ · \/g, '\\u00a0· '\);/.test(readFileSync('src/director/utils.ts', 'utf8')) && /keepTimes\(` · \$\{callTimes\(e\)\}`\)/.test(app) && /keepTimes\(\[shortDay\(e\.date\), callTimes\(e\), e\.location\]/.test(app)
    && /dayLabel\(rehearsal\.date\)\.replace\(\/ \(\\d\{1,2\}\)\$\/, '\\u00a0\$1'\)/.test(app),
    '"6:00 PM" and "December 19" never break inside');
}
// A size chosen in Help (the foot of the page) moved Help ~2,000px out of sight, so the tap looked dead (Grant, 2026-12-19).
check(/onClick=\{e => keepPlace\(e\.currentTarget, \(\) => choose\(s\.id\)\)\}/.test(size), 'every size choice holds the chip just tapped where it was on the screen');
{
  const g = globalThis as unknown as { getComputedStyle: unknown; document: unknown };
  const [gcs, doc] = [g.getComputedStyle, g.document];
  let top = 430;
  const scroller = { scrollHeight: 20000, clientHeight: 700, parentElement: null, moved: 0, scrollBy(_x: number, dy: number) { this.moved += dy; top -= dy; } };
  const card = { scrollHeight: 400, clientHeight: 400, parentElement: scroller };
  const chip = { parentElement: card, getBoundingClientRect: () => ({ top }) } as unknown as Element;
  g.getComputedStyle = (el: unknown) => ({ overflowY: el === scroller ? 'auto' : 'visible' });
  keepPlace(chip, () => { top += 2362; });
  check(scroller.moved === 2362 && top === 430, `the page's own scroller follows the chip it moved (moved ${scroller.moved}, chip at ${top})`);
  scroller.moved = 0;
  keepPlace(chip, () => { /* the browser already kept the place */ });
  check(scroller.moved === 0, 'a browser that kept the place itself is not moved twice');
  const page = { moved: 0, scrollBy(_x: number, dy: number) { this.moved += dy; } };
  g.document = { scrollingElement: page };
  let signTop = 300;
  const signChip = { parentElement: { scrollHeight: 10, clientHeight: 10, parentElement: null }, getBoundingClientRect: () => ({ top: signTop }) } as unknown as Element;
  keepPlace(signChip, () => { signTop += 40; });
  check(page.moved === 40, 'with no scroller around it (the sign-in screen), the document scrolls instead');
  [g.getComputedStyle, g.document] = [gcs, doc];
}
// The staff Player view is a dialog around the whole page; asking only `closest` left every tap in it still (no squish).
{
  const tap = read('./liquidTap.ts');
  check(/root\.contains\(el\.closest\('\[role="dialog"\]'\)\)/.test(tap) && !/\|\| el\.closest\('\[role="dialog"\]'\) \|\|/.test(tap),
    'the tap squishes in the Player view too: only a dialog ON the page (the parts reader) stays still');
}

// ── The password step: one box, then one tap ──
check(/const \[show, setShow\] = useState\(!!link\);/.test(signIn), 'choosing a password shows what is typed, so it is typed once');
check(/Step 1 of 2: choose a password/.test(signIn) && /Step 2 of 2: tap Sign in/.test(PASSWORD_SAVED), 'the two steps say which is which');
{
  const done = signIn.slice(signIn.indexOf('async function choosePassword'), signIn.indexOf('async function signInWithPassword'));
  check(!/setPassword\(''\)/.test(done) && /setShow\(false\);/.test(done) && /setNote\(PASSWORD_SAVED\)/.test(done),
    'the new password stays in its box for sign-in, hidden again so the phone offers to save it');
}
check(/Type it below and tap Sign in/.test(PASSWORD_SET_RELOADED) && /useState\(justSetEmail\(\) \? PASSWORD_SET_RELOADED : ''\)/.test(signIn), 'after a reload the box is empty, and the words say so');

// ── A person, and paper ──
check(A_PERSON === 'A person reads every message.' && /\{A_PERSON\}/.test(signIn) && /\{A_PERSON\}/.test(help), 'the sign-in screen and Help both say a person reads every message');
check(/print your music, your calls and your contract/.test(PAPER_LINE) && /\{PAPER_LINE\}/.test(help), 'Help offers paper to anyone who would rather not use the Hub');
check(/onPhoneSteps && <button[^>]*onClick=\{onPhoneSteps\}><Smartphone[^>]*\/> Using the Hub on your phone<\/button>/.test(help)
  && /onPhoneSteps=\{!preview && coachHidden && coachApplies\(\) \? showCoach : undefined\}/.test(app),
  'the phone steps, once hidden, come back from Help');

// ── The invitation ──
check(/'1\. Tap or click the link below\.'/.test(mail) && /'2\. Choose a password you will remember\./.test(mail) && /'3\. Sign in with your email and that password\./.test(mail)
  && /\.\.\.INVITE_STEPS,\s*\{ link \},/.test(mail), 'the invitation gives the road in as three numbered steps, right before the link');
check(/PAPER_REPLY = 'Stuck, or would you rather have your music and contract on paper\? Reply to this email\./.test(mail) && /PHONES_LINE,\s*PAPER_REPLY,/.test(mail),
  'the invitation offers paper, and a person, by reply');
check(/style="\$\{BUTTON\}">Choose my password<\/a>/.test(mail) && /background:#1f2937;color:#ffffff;font-size:18px/.test(mail),
  'the one-time link is a large button in the HTML');

// ── Plain words ──
const words = [...TOUR_STEPS.flatMap(s => [s.title, s.text]), TOUR_DONE, PAPER_LINE, A_PERSON, PASSWORD_SAVED, PASSWORD_SET_RELOADED, welcomeLine('A')].join(' ');
check(!/—|\b(PWA|sync|upload|app store|cache|browser)\b/i.test(words), 'no em dash and no technical words in what a player reads');
for (const [f, src] of [['TextSize.tsx', size], ['PlayerTour.tsx', tour], ['PlayerHelp.tsx', help]] as const) {
  check(!/fontSize: \d/.test(src), `${f}: no fixed pixel font size inline (use a --m- size)`);
}
{
  const bare = sheet.replace(/\/\*[^]*?\*\//g, '');
  const odd = [...bare.matchAll(/font-size: ([^;}]+)/g)].map(m => m[1].trim()).filter(v => !/^var\(--m-(11|13|15|16|18|22|32)\)$/.test(v));
  check(odd.length === 0, `every font size here is on the player's scale (off it: ${odd.join(', ')})`);
  const corners = [...bare.matchAll(/border-radius: ([^;}]+)/g)].map(m => m[1].trim()).filter(v => !['999px', 'var(--m-box)', 'var(--dir-radius)', '50%'].includes(v));
  check(corners.length === 0, `every corner is a box, a pill or a panel (off it: ${corners.join(', ')})`);
}

check(/Open all my music/.test(TOUR_STEPS[1].text) && /open: `Open all my \$\{what\}`/.test(read('./playerPage.ts')) && /: 'music'/.test(read('./playerPage.ts')), 'the music step names the concert book by the words on its button');

// ── The office's paper copy (the promise PAPER_LINE makes) ──
{
  const ev = (id: string, date: string, more: Partial<CalendarEvent> = {}) => ({ id, date, type: 'Concert', title: id, ensembleIds: ['orch'], status: 'Scheduled', ...more }) as CalendarEvent;
  const events = [ev('past', '2026-12-01'), ev('late', '2027-02-01', { callTime: '19:00' }), ev('early', '2027-02-01', { callTime: '18:00' }), ev('first', '2027-01-10'), ev('off', '2027-01-20', { status: 'Cancelled' }), ev('other', '2027-03-01')];
  const k = (id: string, personnelId: string, status: string, eventIds: string[]) => ({ id, personnelId, status, eventIds }) as unknown as Contract;
  const contracts = [k('a', 'p1', 'Sent', ['past', 'first', 'off', 'late', 'early']), k('b', 'p1', 'Draft', ['other']), k('c', 'p2', 'Signed', ['other'])];
  const got = paperCalls('p1', contracts, events, '2026-12-19').map(e => e.id).join(',');
  check(got === 'first,early,late', `paper lists their calls from today on, in order, with no cancelled call, no draft, nobody else's (got ${got})`);
  check(telHref('(678) 617-2626') === 'tel:6786172626' && telHref('+1 404 555 0100') === 'tel:+14045550100' && telHref('call me') === '' && telHref('12') === '', 'a phone number becomes a link a phone can dial, and nothing else does');
  const card = read('../personnel/PlayerCard.tsx');
  const paper = read('../personnel/PaperCopy.tsx');
  const people = read('../personnel/PersonnelManager.tsx');
  check(/<PaperCopy name=\{person\.name\} section=\{person\.section\} calls=\{props\.paperCalls\} office=\{props\.office\} \/>/.test(card)
    && /paperCalls=\{paperCalls\(open\.id, contracts, events, todayStr\(\)\)\}/.test(people), 'every player card has the paper block, with their calls');
  check(/Print their calls/.test(paper) && /printViaPopup\(/.test(paper) && /className="dir-signup-print-host"/.test(paper), 'the calls print through the contract sheet\'s path, from an off-screen host');
  check(/open the Player view/.test(paper) && /part book and tap Print/.test(paper) && /open it on the Pay tab and tap Print/.test(paper), 'the card says how to print their music and their contract');
  check(/href=\{telHref\(contact\.phone\)\}>.*Call \{firstName\(person\.name\)\}/.test(card), 'a phone number on the card is a Call link');
  check(!/display: 'none'|display: none;/.test(paper) && !/—/.test(paper), 'the print host is never display:none, and no em dash');
}

if (failed) { console.error(`\n${failed} check(s) failed`); process.exit(1); }
console.log('\nplayerHelp: all checks pass');
