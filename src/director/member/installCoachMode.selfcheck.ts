/** "Add the app" card: dismissed leaves a link, installed or desktop leaves nothing. Run:
 *   node --experimental-strip-types src/director/member/installCoachMode.selfcheck.ts */
import { installCoachMode as m } from './installCoachMode.ts';

let failures = 0;
const check = (c: unknown, msg: string) => { if (!c) { failures++; console.error(`  ✗ ${msg}`); } };

check(m(false, false, 'ios') === 'card', 'fresh phone shows the card');
check(m(true, false, 'ios') === 'link', 'dismissed phone shows the link');
check(m(true, false, 'android') === 'link', 'dismissed android shows the link');
check(m(false, true, 'ios') === 'none' && m(true, true, 'ios') === 'none', 'installed shows nothing');
check(m(false, false, 'desktop') === 'none' && m(true, false, 'desktop') === 'none', 'desktop shows nothing');

if (failures) { console.error(`installCoachMode self-check: ${failures} failed`); process.exit(1); }
console.log('installCoachMode self-check OK');
