import type { Contract, ContractTemplate } from '../types.ts';
import { formatCents, basisSuffix, contractTotalCents } from './contractMoney.ts';
import { displayName } from '../../shared/personName.ts';
import { richTextToPlain } from '../../shared/richTextParse.ts';

/**
 * Contract prose for the paid roster (#personnel): the `{{placeholder}}`
 * vocabulary, the resolver that fills tokens from a Contract's STRUCTURED
 * fields, and the neutral starter templates the editor offers.
 *
 * The prose never becomes a second source of truth for the numbers: a
 * template's `bodyText` holds tokens, a contract freezes that text verbatim
 * at issue (`termsText` + `templateId`/`templateVersion`), and the numbers
 * are substituted at RENDER time from the same structured fields the rules
 * freeze once the contract is signed. Editing a template after issue
 * therefore never changes anyone's terms, and a rate never lives in two
 * places.
 *
 * Imported by the personnel screens AND by scripts/seed-as-org.mjs (Node
 * strips the types — the generate-feeds pattern), which is why imports here
 * carry explicit `.ts` extensions and why this module must stay free of
 * browser/org globals: the org name is an argument, not an ORG read.
 */

/** The tokens the resolver understands, with the help text the editor shows. */
export const CONTRACT_TOKENS: { token: string; meaning: string }[] = [
  { token: '{{orgName}}',   meaning: 'the organization’s full name' },
  { token: '{{name}}',      meaning: 'the person’s name, first name first' },
  { token: '{{position}}',  meaning: 'the contracted position, e.g. Principal' },
  { token: '{{section}}',   meaning: 'the contracted section, e.g. Violin I' },
  { token: '{{seat}}',      meaning: 'the contracted seat number' },
  { token: '{{season}}',    meaning: 'the season label, e.g. 2026-27' },
  { token: '{{startDate}}', meaning: 'the engagement start date, written out' },
  { token: '{{endDate}}',   meaning: 'the engagement end date, written out' },
  { token: '{{baseRate}}',  meaning: 'the base rate with its basis, e.g. $150.00/service' },
  { token: '{{quantity}}',  meaning: 'the expected number of services / weeks / hours' },
  { token: '{{estimatedTotal}}', meaning: 'the estimated total including line items' },
];

/**
 * A contract not yet signed that carries no agreement text: what a template's
 * "Attach" button fills. Contracts made by the sheet, the importer and
 * "+ Add player" start this way. Signed and Void are never touched (their
 * terms are frozen by the rules).
 */
export function needsAgreement(c: Pick<Contract, 'status' | 'termsText'>): boolean {
  return (c.status === 'Draft' || c.status === 'Sent') && !c.termsText?.trim();
}

/**
 * The template's concert-dress sentences as plain text, which Edit Event
 * offers for a concert's Dress field so the concert page says what the
 * contract says. A sentence counts when it says "concert dress": a
 * "Dress and conduct." heading and a "dress rehearsal" do not. '' when the
 * template says nothing about dress.
 */
export function dressWording(bodyText: string): string {
  // Split by matching, not a lookbehind: Safari before 16.4 cannot parse one.
  return (richTextToPlain(bodyText).match(/[^.!?\n]+[.!?]*/g) ?? [])
    .map(s => s.trim())
    .filter(s => /\bconcert dress\b/i.test(s))
    .join(' ');
}

/** "2026-09-01" → "September 1, 2026". Anything unparsable passes through. */
export function longDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    .toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

/** The printed Term line: written-out dates, one date for a one-day contract. */
export const termText = (c: Pick<Contract, 'startDate' | 'endDate'>): string =>
  [...new Set([c.startDate, c.endDate].filter((d): d is string => !!d))].map(longDate).join(' through ');

/** "December 9, 2026, 3:04 PM EST": the ONE way a signing time is written,
 *  on the contract sheet and on paper, in the zone given (the org's). */
export const signedAtText = (ms: number | undefined, timeZone: string): string =>
  new Date(ms ?? 0).toLocaleString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
    timeZone, timeZoneName: 'short',
  });

/** What each one-way step on the contract sheet asks before it writes: the
 *  sentence, the button that does it, and whether that button is red. `paid`
 *  is what has been paid on the contract so far, in cents. */
export function contractQuestion(
  step: 'sent' | 'countersign' | 'void' | 'delete', name: string, paid: number, orgName: string,
): { text: string; yes: string; danger: boolean } {
  switch (step) {
    case 'sent': return {
      text: `Mark as sent? ${name} will now see this contract and its fee in the Hub and can accept it there. If they have set up sign-in, the Hub emails them that it is ready, with no terms or amounts.`,
      yes: 'Mark as sent', danger: false,
    };
    case 'countersign': return {
      text: `Countersign ${name}’s contract for ${orgName}? Your name and the time are recorded, and it cannot be undone.`,
      yes: 'Countersign', danger: false,
    };
    case 'void': return {
      text: `Void this contract? It takes ${name} off the calls it covers, and they see it marked void. It cannot be undone, and nothing more will be owed on it.`
        + (paid > 0 ? ` The ${formatCents(paid)} already paid on it stays on record.` : ''),
      yes: 'Void it', danger: true,
    };
    case 'delete': return {
      text: `Delete this draft? ${name} never saw it, and it cannot be brought back.`,
      yes: 'Delete it', danger: true,
    };
  }
}

/**
 * What an empty known token prints: a ruled blank to fill in by hand. The
 * underscores are joined by U+2060 (word joiner, zero width) because the
 * prose renders as rich text, where two underscores in a row are underline
 * markup and a plain "______" would vanish from the page.
 */
export const BLANK = '_\u2060_\u2060_\u2060_\u2060_\u2060_\u2060_\u2060_\u2060_\u2060_';

/**
 * Fill `{{placeholder}}` tokens in contract prose from the contract's
 * structured fields. A KNOWN token whose field is empty renders a ruled
 * BLANK: a visible gap on the printed page beats silently vanishing text. An
 * UNKNOWN token is left verbatim, so a typo in a template shows up as
 * exactly what it is instead of disappearing.
 */
export function resolveContractTokens(
  text: string,
  c: Pick<Contract,
    'personnelName' | 'position' | 'section' | 'seat' | 'season'
    | 'startDate' | 'endDate'
    | 'baseRateCents' | 'baseRateBasis' | 'baseRateQuantity' | 'lineItems'>,
  orgName: string,
): string {
  const total = contractTotalCents(c);
  const values: Record<string, string | undefined> = {
    orgName: orgName,
    // Rosters store "Chen, Grace"; a sentence reads "Grace Chen".
    name: c.personnelName ? displayName(c.personnelName) : undefined,
    position: c.position || undefined,
    section: c.section || undefined,
    seat: c.seat != null ? String(c.seat) : undefined,
    season: c.season || undefined,
    startDate: c.startDate ? longDate(c.startDate) : undefined,
    endDate: c.endDate ? longDate(c.endDate) : undefined,
    baseRate: `${formatCents(c.baseRateCents)}${basisSuffix(c.baseRateBasis)}`,
    quantity: c.baseRateQuantity != null ? String(c.baseRateQuantity) : undefined,
    estimatedTotal: total != null ? formatCents(total) : undefined,
  };
  return text.replace(/\{\{\s*([A-Za-z]+)\s*\}\}/g, (raw, key: string) =>
    key in values ? (values[key] ?? BLANK) : raw);
}

/**
 * Neutral starter templates, one per position category. DELIBERATELY
 * placeholder language: building from a real Alpharetta Symphony agreement
 * was considered and declined as too invasive (docs/fair-copy/as-demo-plan.md),
 * and each starter says so in its own closing line. Real language pastes
 * over `bodyText` later without touching the schema — that is the whole
 * point of keeping prose out of the structured fields.
 */
export const STARTER_TEMPLATES: Pick<ContractTemplate, 'name' | 'category' | 'bodyText'>[] = [
  {
    name: 'Musician engagement (per service)',
    category: 'chair',
    bodyText:
      '{{orgName}} (the “Orchestra”) engages {{name}} (the “Musician”) '
      + 'as {{position}}, {{section}}, for the {{season}} season, '
      + 'from {{startDate}} through {{endDate}}.\n\n'
      + 'The Orchestra will compensate the Musician at {{baseRate}} for an expected '
      + '{{quantity}} services, plus any additional amounts itemized in this agreement, '
      + 'for an estimated total of {{estimatedTotal}}. Actual compensation is settled '
      + 'against services performed.\n\n'
      + 'Attendance at contracted services is required. A Musician unable to attend a '
      + 'service must arrange a substitute with the personnel manager in advance. '
      + 'Compensation is paid within fourteen days of the close of each concert cycle.\n\n'
      + 'This is generic placeholder language for demonstration — it is not the '
      + 'Orchestra’s agreement text and creates no obligation.',
  },
  {
    name: 'Podium engagement',
    category: 'podium',
    bodyText:
      '{{orgName}} (the “Orchestra”) engages {{name}} as {{position}} '
      + 'for the {{season}} season, from {{startDate}} through {{endDate}}.\n\n'
      + 'The engagement covers musical preparation and direction of the Orchestra’s '
      + 'rehearsals and performances as scheduled for the season. The Orchestra will '
      + 'compensate the engaged artist at {{baseRate}}, plus any additional amounts '
      + 'itemized in this agreement, for an estimated total of {{estimatedTotal}}.\n\n'
      + 'Programming, scheduling, and personnel decisions are made in consultation with '
      + 'the Orchestra’s leadership.\n\n'
      + 'This is generic placeholder language for demonstration — it is not the '
      + 'Orchestra’s agreement text and creates no obligation.',
  },
  {
    name: 'Staff agreement',
    category: 'staff',
    bodyText:
      '{{orgName}} (the “Orchestra”) engages {{name}} as {{position}} '
      + 'for the {{season}} season, from {{startDate}} through {{endDate}}.\n\n'
      + 'The Orchestra will compensate the staff member at {{baseRate}}, plus any '
      + 'additional amounts itemized in this agreement, for an estimated total of '
      + '{{estimatedTotal}}. Duties are as agreed with the Orchestra’s leadership '
      + 'and may be adjusted by mutual consent.\n\n'
      + 'This is generic placeholder language for demonstration — it is not the '
      + 'Orchestra’s agreement text and creates no obligation.',
  },
];
