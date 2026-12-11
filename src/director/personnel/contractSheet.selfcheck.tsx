/**
 * Runnable self-check:
 *   npx tsx --tsconfig tsconfig.app.json \
 *     --import ./scripts/vite-defines-shim.mjs \
 *     src/director/personnel/contractSheet.selfcheck.tsx
 *
 * Renders the REAL printed agreement (ContractPrintSheet, exported for
 * exactly this) with react-dom/server and asserts on the HTML.
 *
 * Why this exists: a contract is signed text. `termsText` is frozen verbatim
 * at issue next to a templateVersion so that editing a template never changes
 * what somebody already agreed to — and the moment the sheet began rendering
 * that prose as RICH text rather than blank-line-split paragraphs, "what the
 * page says" gained a second way to drift from "what was typed". The prose
 * self-check in src/shared pins the parser; this one pins the document.
 *
 * The promise: prose with no markup in it renders exactly the words that were
 * typed, in the same paragraphs, with every {{token}} resolved.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { ContractPrintSheet, PaymentsSection } from './ContractSheet.tsx';
import { PayTab, type PlayerCardProps } from './PlayerCard.tsx';
import { markPaidQuestion, noPaymentNote, removePaymentQuestion, takesPayment } from './contractMoney.ts';
import { STARTER_TEMPLATES, dressWording, needsAgreement, resolveContractTokens } from './contractTerms.ts';
import type { Contract, Payment, Personnel } from '../types.ts';
import { byScoreSectionSeat, sectionIsInstrument } from './personnelOrder.ts';
// The sheet stamps the org's own name; resolve the expected text with the
// same one rather than a literal, so this check is org-agnostic.
import { ORG } from '../../org/index.ts';
import { MEMBER_CONTRACT_KEYS } from '../../shared/memberView.ts';
import { titleText } from '../../shared/printPopup.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const BASE: Contract = {
  id: 'c1',
  personnelId: 'p1',
  personnelName: 'Avery Lin',
  category: 'chair',
  position: 'Principal',
  section: 'Violin I',
  seat: 1,
  season: '2026-27',
  startDate: '2026-09-01',
  endDate: '2027-05-30',
  baseRateCents: 15000,
  baseRateBasis: 'per-service',
  baseRateQuantity: 20,
  status: 'Draft',
};

const render = (c: Contract) => renderToStaticMarkup(<ContractPrintSheet contract={c} />);
/** Visible words only — tags out, entities back to characters. */
const textOf = (html: string) =>
  html.replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').trim();

// ── Every starter template must survive the round trip word for word ─────
for (const tpl of STARTER_TEMPLATES) {
  const c = { ...BASE, termsText: tpl.bodyText };
  const html = render(c);
  const shown = textOf(html);
  const expected = resolveContractTokens(tpl.bodyText, c, ORG.orgFullName);

  for (const para of expected.split(/\n{2,}/)) {
    const words = para.replace(/\s+/g, ' ').trim();
    if (!words) continue;
    assert(shown.includes(words), `"${tpl.name}": paragraph missing from the sheet:\n  ${words.slice(0, 120)}`);
  }
  // Paragraph breaks are still breaks, not a run-on wall of text.
  const paras = expected.split(/\n{2,}/).filter(p => p.trim()).length;
  assert(
    (html.match(/rt-blank/g) ?? []).length >= paras - 1,
    `"${tpl.name}": ${paras} paragraphs but only ${(html.match(/rt-blank/g) ?? []).length} breaks`,
  );
  // No leftover markup characters where prose is meant to be.
  assert(!shown.includes('{{'), `"${tpl.name}": an unresolved token reached the page`);
}

// ── Tokens resolve on the page, from the structured fields ───────────────
const tokened = render({ ...BASE, termsText: '{{name}} plays {{section}} at {{baseRate}} for {{quantity}} services.' });
assert(
  textOf(tokened).includes('Avery Lin plays Violin I at $150.00/service for 20 services.'),
  `tokens resolve on the rendered sheet, got: ${textOf(tokened).slice(0, 200)}`,
);
// A KNOWN token with no value is an em dash, never a silent gap.
const missing = render({ ...BASE, section: undefined, termsText: 'Section: {{section}}.' });
assert(textOf(missing).includes('Section: —.'), 'an empty known token prints an em dash');

// ── Formatting works, because that is the point of the change ────────────
const marked = render({ ...BASE, termsText: '**Attendance is required.**\n\n- Rehearsals\n- Concerts' });
assert(marked.includes('<strong>Attendance is required.</strong>'), 'bold renders on the sheet');
assert(marked.includes('rt-item'), 'a list renders on the sheet');

// ── A link in a contract is a link; a javascript: target is NOT ──────────
const linked = render({ ...BASE, termsText: 'See the [handbook](https://example.test/h).' });
assert(linked.includes('href="https://example.test/h"'), 'an external link renders');
assert(linked.includes('rel="noopener noreferrer"'), 'an external link is rel-guarded');

const hostile = render({ ...BASE, termsText: 'Click [here](javascript:alert(1)) now.' });
assert(!/<a[^>]*javascript:/i.test(hostile), 'no javascript: href reaches a signed contract');
assert(
  textOf(hostile).includes('Click [here](javascript:alert(1)) now.'),
  `a rejected target stays literal, got: ${textOf(hostile).slice(0, 160)}`,
);

// ── Prose with no markup at all is untouched, apostrophes and all ────────
const plain = 'The Musician\'s fee is 2 * 3 dollars per service (see below).';
assert(textOf(render({ ...BASE, termsText: plain })).includes(plain), 'plain prose round-trips verbatim');

// ── A contract the player accepted in the Hub says so, without the address ──
{
  const signed = { ...BASE, status: 'Signed' as const, signature: 'Avery Lin', signedAt: 1_800_000_000_000 };
  const hub = textOf(render({ ...signed, acceptedBy: 'avery@orchestra.test' }));
  assert(hub.includes('Accepted by the player in the Hub ·') && !hub.includes('avery@orchestra.test'), 'an accepted contract prints "Accepted by the player in the Hub" and no address');
  assert(textOf(render(signed)).includes('Signature (typed) ·'), 'one the office signed still prints "Signature (typed)"');
}

// ── The player's own printed copy: only what memberHome sends them ───────
// MEMBER_CONTRACT_KEYS carries no signature, acceptedBy, countersignedBy or
// notes, so the sheet must say signed / countersigned from the times alone,
// and nothing the player was not sent can reach the page.
{
  const office = {
    ...BASE, status: 'Countersigned' as const, termsText: '{{name}} plays {{section}}.',
    signature: 'Avery Lin', signedAt: 1_800_000_000_000, acceptedBy: 'avery@orchestra.test',
    countersignedBy: 'Office Person', countersignedAt: 1_800_100_000_000,
    notes: 'INTERNAL NOTE never for the player',
  };
  const projected = Object.fromEntries(
    Object.entries(office).filter(([k]) => k === 'id' || (MEMBER_CONTRACT_KEYS as readonly string[]).includes(k)),
  ) as unknown as Contract;
  const shown = textOf(render(projected));
  assert(shown.includes('Avery Lin plays Violin I.'), 'the player copy fills the agreement\'s tokens');
  assert(shown.includes('$150.00/service') && shown.includes('$3,000.00'), `the player copy prints the fee lines, got: ${shown.slice(0, 300)}`);
  assert(shown.includes(`Signed · ${new Date(office.signedAt).toLocaleString()}`), 'the player copy says when they signed');
  assert(shown.includes(`Countersigned for ${ORG.orgFullName} · ${new Date(office.countersignedAt).toLocaleString()}`), 'the player copy says when the office countersigned');
  for (const hidden of ['INTERNAL NOTE', 'avery@orchestra.test', 'Office Person']) {
    assert(!shown.includes(hidden), `the player copy never prints "${hidden}"`);
  }
  // The signed line reads first name first: "I accept" stores the raw
  // personnelName, and the live roster stores "Last, First".
  const sigLine = (html: string) => textOf((html.match(/<span class="signup-sheet-sig">([^<]*)<\/span>/) ?? [])[1] ?? '');
  const commaSig = sigLine(render({ ...projected, personnelName: 'Lin, Avery' }));
  assert(commaSig === 'Avery Lin', `the signed line prints "Avery Lin", never "Lin, Avery", got "${commaSig}"`);
  assert(sigLine(render({ ...office, signature: 'Avery Lin' })) === 'Avery Lin', 'a typed office signature prints as typed');
  const sent = textOf(render({ ...projected, status: 'Sent', signedAt: undefined, countersignedAt: undefined }));
  assert(sent.includes('Signature · date') && !sent.includes('Signed ·'), 'a Sent copy leaves the signature line open');
}

// ── The attendance sheet's order and person line (personnelOrder.ts) ─────
{
  const p = (name: string, instrument: string, section: string, seat?: number) =>
    ({ id: name, name, instrument, section, seat, status: 'Contracted' }) as Personnel;
  const sorted = [
    p('B Two', 'Violin', 'Violin II', 1), p('A One', 'Violin', 'Violin I', 2),
    p('C Cello', 'Cello', 'Cello', 1), p('D One', 'Violin', 'Violin I', 1),
    p('E Two', 'Violin', 'Violin II', 2), p('F Flute', 'Flute', 'Flute', 1),
  ].sort(byScoreSectionSeat).map(x => x.name);
  assert(
    sorted.join('|') === 'F Flute|D One|A One|B Two|E Two|C Cello',
    `Violin I stays ahead of Violin II, seats inside, got: ${sorted.join('|')}`,
  );
  assert(sectionIsInstrument({ instrument: 'Flute', section: ' flute ' }), 'Flute / flute is one word');
  assert(!sectionIsInstrument({ instrument: 'Violin', section: 'Violin I' }), 'Violin / Violin I are both shown');
  assert(!sectionIsInstrument({ instrument: undefined, section: undefined }), 'no section is not a repeat');
}

// ── {{name}} reads first name first, however the roster stored it ────────
for (const stored of ['Lin, Avery', 'Avery Lin']) {
  const got = resolveContractTokens('engages {{name}}', { ...BASE, personnelName: stored }, 'O');
  assert(got === 'engages Avery Lin', `{{name}} from "${stored}" read "${got}"`);
}

// ── "Attach" fills only unsigned contracts that have no agreement ─────────
assert(needsAgreement({ status: 'Draft' }), 'a Draft with no text needs one');
assert(needsAgreement({ status: 'Sent', termsText: '  ' }), 'a Sent contract with blank text needs one');
assert(!needsAgreement({ status: 'Draft', termsText: 'Terms' }), 'text already attached is kept');
for (const status of ['Signed', 'Countersigned', 'Void'] as const) {
  assert(!needsAgreement({ status }), `${status} terms are frozen, never attached to`);
}

// ── Edit Event's Dress offer: the contract's concert-dress sentences only ──
{
  const men = 'Concert dress for men is a tuxedo, a white wing-tip collar shirt and black socks.';
  const women = 'Concert dress for women is all black: black trousers or a long skirt, black shoes.';
  const body = '**Musician Agreement**\n\n'
    + 'This agreement covers the rehearsals and dress rehearsal for each concert.\n\n'
    + `**6. Dress and conduct.** ${men} ${women} The Musician will treat colleagues with respect.\n\n`
    + '**7. Recording.** The Orchestra may record Services.';
  const got = dressWording(body);
  assert(got === `${men} ${women}`, `dress wording is the two concert-dress sentences, got: "${got}"`);
  for (const t of STARTER_TEMPLATES) {
    assert(dressWording(t.bodyText) === '', `"${t.name}" says nothing about dress, so nothing is offered`);
  }
}

// ── A print window's title is text: a name never becomes markup there ────
{
  const t = titleText('AISO contract, </title><form action="x"><input name="pw"></form>');
  assert(!t.includes('<') && !t.includes('>') && !t.includes('"'), `the title stays text, got: ${t}`);
  assert(titleText('Grace Chen & Co') === 'Grace Chen &#38; Co', 'an ampersand is written as text');
}

// ── "Mark paid": only an agreed contract takes a payment, and it asks first;
// removing a payment asks first too ──
// Rendered for real, on the contract sheet's Payments and the card's Pay tab.
{
  const flat = (status: Contract['status']): Contract => ({ ...BASE, status, baseRateBasis: 'flat', baseRateCents: 35000, personnelName: 'Chen, Grace' });
  const noop = async () => {};
  const sheet = (status: Contract['status']) => textOf(renderToStaticMarkup(
    <PaymentsSection contract={flat(status)} payments={[]} onMarkPaid={noop} onDeletePayment={noop} />));
  const card = (status: Contract['status']) => textOf(renderToStaticMarkup(
    <PayTab {...({ person: { id: 'p1', name: 'Chen, Grace' }, contact: null, concert: null, contract: flat(status),
      contracts: [], payments: [], extraSeats: [], reachNote: () => null } as unknown as PlayerCardProps)} total={35000} paid={0} />));
  for (const status of ['Draft', 'Sent', 'Void'] as const) {
    assert(!takesPayment({ status }), `a ${status} contract takes no payment`);
    for (const [where, text] of [['sheet', sheet(status)], ['card', card(status)]]) {
      assert(!text.includes('Mark paid $') && !/Mark paid(?! appears)/.test(text), `${where}: no Mark paid on a ${status} contract, got: ${text}`);
      assert(text.includes(noPaymentNote({ status })!), `${where}: a ${status} contract says why it takes no payment`);
    }
  }
  for (const status of ['Signed', 'Countersigned'] as const) {
    assert(takesPayment({ status }) && noPaymentNote({ status }) === null, `a ${status} contract takes a payment`);
    for (const [where, text] of [['sheet', sheet(status)], ['card', card(status)]]) {
      assert(/Mark paid/.test(text), `${where}: Mark paid is offered on a ${status} contract`);
      assert(!/Record it/.test(text), `${where}: Mark paid asks first; nothing is recorded in one tap`);
    }
  }
  assert(markPaidQuestion(35000, 'Grace Chen', 'Zelle', 'today') === 'Record $350.00 paid to Grace Chen by Zelle today?',
    `the question names the amount, the player, how and when, got: ${markPaidQuestion(35000, 'Grace Chen', 'Zelle', 'today')}`);
  // Both buttons open the question; only "Record it" writes.
  const cardSrc = readFileSync(new URL('./PlayerCard.tsx', import.meta.url), 'utf8');
  const sheetSrc = readFileSync(new URL('./ContractSheet.tsx', import.meta.url), 'utf8');
  assert(/onClick=\{\(\) => setConfirmPaid\(true\)\}>Mark paid</.test(cardSrc), 'the card\'s Mark paid only opens the question');
  assert(/onClick=\{\(\) => setConfirming\(true\)\}>\s*Mark paid/.test(sheetSrc), 'the sheet\'s Mark paid only opens the question');
  assert(cardSrc.includes('markPaidQuestion(') && sheetSrc.includes('markPaidQuestion('), 'card and sheet ask the same question');
  // Removing a payment asks too: the trash icon only opens the question.
  const withPay = renderToStaticMarkup(
    <PaymentsSection contract={flat('Signed')} onMarkPaid={noop} onDeletePayment={noop}
      payments={[{ id: 'pay1', contractId: 'c1', personnelId: 'p1', amountCents: 37000, paidOn: '2026-12-09', method: 'paypal' } as Payment]} />);
  assert(withPay.includes('aria-label="Delete this payment"') && !/Remove it/.test(withPay), 'a payment shows its trash icon and no question until it is tapped');
  assert(removePaymentQuestion(37000, 'December 9', 'Celeste Vanterpool') === 'Remove the $370.00 payment of December 9 to Celeste Vanterpool?',
    `the remove question names the amount, the day and the player, got: ${removePaymentQuestion(37000, 'December 9', 'Celeste Vanterpool')}`);
  assert(/aria-label="Delete this payment" onClick=\{\(\) => setRemoving\(p\.id\)\}/.test(sheetSrc), 'one tap on the trash icon only opens the question');
  assert((sheetSrc.match(/onDeletePayment\(/g) ?? []).length === 1 && /await onDeletePayment\(p\.id\);[^\n]*>Remove it</.test(sheetSrc), 'only "Remove it" removes a payment');
  assert(sheetSrc.includes('removePaymentQuestion('), 'the sheet asks the remove question');
  // The card's Remove beside a payment: same question, same one-tap rule.
  const cardWithPay = textOf(renderToStaticMarkup(
    <PayTab {...({ person: { id: 'p1', name: 'Chen, Grace' }, contact: null, concert: null, contract: flat('Signed'), contracts: [], extraSeats: [], reachNote: () => null,
      payments: [{ id: 'pay1', contractId: 'c1', personnelId: 'p1', amountCents: 37000, paidOn: '2026-12-09', method: 'paypal' }] } as unknown as PlayerCardProps)} total={35000} paid={37000} />));
  assert(/\bRemove\b/.test(cardWithPay) && !/Remove it/.test(cardWithPay), `card: a payment shows Remove and no question until it is tapped, got: ${cardWithPay}`);
  assert(/onClick=\{\(\) => setRemovingPay\(p\.id\)\}>Remove</.test(cardSrc), 'card: one tap on Remove only opens the question');
  assert((cardSrc.match(/onDeletePayment\(/g) ?? []).length === 1 && /props\.onDeletePayment\(p\.id\); \}\}>Remove it</.test(cardSrc), 'card: only "Remove it" removes a payment');
  assert(cardSrc.includes('removePaymentQuestion('), 'card: asks the remove question');
  const mgr = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  assert((mgr.match(/takesPayment\(open(CC|Contract)\)/g) ?? []).length === 2, 'the manager refuses a payment on a contract that takes none, behind both buttons');
}

console.log('contractSheet.selfcheck: ok');
