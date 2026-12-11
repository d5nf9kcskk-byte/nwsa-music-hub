/**
 * Does this text name that instrument? (#part-books) The ONE rule, for the
 * school's "your part" match (`findPartForInstrument`, src/director/utils.ts)
 * and AISO's (`partIsMine`, src/shared/memberView.ts, which the `memberPart`
 * guard also asks). Two copies had drifted: AISO's matched any one shared
 * word, so "Horn in F 1" reached a first clarinet ("in"), "Alto Flute" an
 * alto sax and "Bass Flute" a double bass.
 *
 * Zero imports on purpose: it is bundled into the personnel functions and
 * loads under plain Node in the self-checks. Pinned by
 * `partForInstrument.selfcheck.ts` (school) and `memberView.selfcheck.ts` (AISO).
 */

/** A word that NAMES an instrument when it follows another word: in "bass
 *  trombone", "bass clarinet" or "bass drum" the first word only modifies it. */
const HEAD_NOUN = /^[\s-]+(trombone|clarinet|drums?|guitar|flute|sax(ophone)?|oboe|trumpet|tuba|horn|voice|recorder)\b/;

/** Instruments named by another instrument's name with a word in front, each
 *  its own instrument: "trombone" is not "bass trombone", "horn" not "english
 *  horn", "flute" not "alto flute", "bassoon" not "contrabassoon". Bass
 *  Trumpet is Korngold's Glück; add one when a card first carries it. */
const PAIRED = /\b(?:bass[\s-]+(?:trombone|clarinet|drum|trumpet|flute)|english[\s-]+horn|alto[\s-]+flute|piccolo[\s-]+trumpet|(?:contra|double[\s-]+)bassoon)$/;

/**
 * Does `hay` name the instrument `needle`? It may END a longer word ("cello" in
 * "violoncello", "bass" in "contrabass") or be plural ("basses"), but never
 * START one ("bass" is not "bassoon"), never merely modify another
 * instrument ("bass" is not "bass trombone") and never be the last word of a
 * two-word one ("trombone" is not "bass trombone"). Both already lower case.
 */
export function namesInstrument(hay: string, needle: string): boolean {
  if (!needle) return false;
  const re = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(e?s)?(?![a-z])', 'g');
  for (const m of hay.matchAll(re)) {
    const at = m.index ?? 0;
    if (HEAD_NOUN.test(hay.slice(at + m[0].length))) continue;
    if (PAIRED.test(hay.slice(0, at) + needle) && !PAIRED.test(needle)) continue;
    return true;
  }
  return false;
}
