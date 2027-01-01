/**
 * One look for every phone number in Personnel (#phone-format, Grant,
 * 2026-12-31): "(404) 555-0101", an extension as "(404) 555-0101 ext. 12".
 *
 * Zero imports: the app, the functions bundle (the sheet sync) and plain Node
 * scripts all load it.
 */

/**
 * A US number in the one format. Anything that is not surely one US number
 * (another country's, too few digits, two numbers, words) comes back as typed,
 * only trimmed: a digit is never dropped or guessed. Twice is the same as once.
 */
export function formatPhone(v: string): string {
  const t = v.trim();
  if (t.length > 60) return t; // a sentence, never one number
  const x = /^(.+?)[\s,;]*(?:extension|extn|ext|x|#)[\s.:]*(\d{1,6})$/i.exec(t);
  const main = x ? x[1] : t;
  // A US area code never starts with 0 or 1, so "01 23 45 67 89" is not one.
  const us = /^1?([2-9]\d\d)(\d{3})(\d{4})$/.exec(main.replace(/\D/g, ''));
  if (!us || /[\p{L}#*?]/u.test(main)) return t;
  // A plus that is not +1 is another country's code ("+65 6123 4567" has ten digits too).
  if (main.replace(/^[\s(]*\+[\s(]*1/, '').includes('+')) return t;
  // "555-0101 / 102" is two numbers; "404/555-0101" is one.
  const cut = main.search(/[/,;&|\\\n]/);
  if (cut >= 0 && main.slice(0, cut).replace(/\D/g, '').length > 4) return t;
  // "138 1234 5678" is how a mobile in China is written, not a 1 and ten digits.
  if (/^\D*\d{3}\D+\d{4}\D+\d{4}\D*$/.test(main)) return t;
  return `(${us[1]}) ${us[2]}-${us[3]}${x ? ` ext. ${x[2]}` : ''}`;
}

/** The number a phone dials or texts: formatPhone's extension left off. */
export const withoutExt = (v: string): string => v.replace(/ ext\. \d+$/, '');

/** A contact write with its phone boxes formatted. Never the payment handle, even a Zelle phone. */
export function withPhones<T extends { phone?: unknown; emergencyPhone?: unknown }>(c: T): T {
  const out = { ...c };
  for (const k of ['phone', 'emergencyPhone'] as const) if (typeof out[k] === 'string') out[k] = formatPhone(out[k]);
  return out;
}
