import { findPartForInstrument } from './utils.ts';

// The "your part" match on a piece card. Every label list below is copied from a
// live card (order included: the first matching link wins), so these pin what a
// student is actually handed. The bass cases were wrong on nine cards and the
// bassoon cases on thirteen before `namesInstrument` (2026-11-17).

const assert = (ok: boolean, msg: string) => { if (!ok) throw new Error(msg); };
const part = (labels: string[], instrument: string) =>
  findPartForInstrument({ partsLinks: labels.map(instrument => ({ instrument, url: 'https://example.invalid/' })) }, instrument)?.instrument;

const BATTLE_HYMN = ['Full Score', 'Piano-Conductor', 'Flute 1', 'Flute 2 / Piccolo', 'Oboe 1-2', 'Clarinet 1 in B♭',
  'Clarinet 2 in B♭', 'Bassoon 1-2', 'Horn 1-2 in F', 'Horn 3-4 in F', 'Trumpet 1 in B♭', 'Trumpet 2 in B♭',
  'Trumpet 3 in B♭', 'Trombone 1-2', 'Trombone 3', 'Tuba', 'Timpani', 'Percussion (Drums)', 'Harp', 'Violin I',
  'Violin II', 'Viola', 'Cello', 'Double Bass'];
assert(part(BATTLE_HYMN, 'Bass') === 'Double Bass', 'Bass finds "Double Bass", not the Bassoon book listed first');
assert(part(BATTLE_HYMN, 'Bassoon') === 'Bassoon 1-2', 'Bassoon finds its own book');
assert(part(BATTLE_HYMN, 'Violin II') === 'Violin II', 'Violin II is never handed Violin I');
assert(part(BATTLE_HYMN, 'Percussion') === 'Percussion (Drums)', 'a parenthesis does not stop a match');
assert(part(BATTLE_HYMN, 'Trumpet') === 'Trumpet 1 in B♭', 'Trumpet ↔ "Trumpet 1 in B♭"');

const MARCHE = ['Score', 'Flute 1-2', 'Flute 3-Piccolo', 'Oboe 1-2', 'Clarinet 1-2', 'Bassoon 1-2', 'Horn 1-2',
  'Horn 3-4', 'Trumpet 1-2', 'Trombone 1-2', 'Trombone 3', 'Tuba', 'Timpani', 'Percussion', 'Bass Drum-Cymbals',
  'Harp', 'Violin 1', 'Violin 2', 'Viola', 'Cello-Bass'];
assert(part(MARCHE, 'Bass') === 'Cello-Bass', 'Bass skips "Bass Drum-Cymbals" and finds the combined book');
assert(part(MARCHE, 'Cello') === 'Cello-Bass', 'Cello still finds the combined book');

const PECHEURS = ['Score', 'Bassoon 1-2', 'Cello and Bass', 'Clarinet 1-2', 'Cornet 1-2', 'Flute 1-2', 'Harp',
  'Horn 1-2', 'Horn 3-4', 'Oboe 1-2 and English Horn', 'Tenor Saxophone', 'Timpani', 'Trombone 1-2', 'Trombone 3',
  'Viola', 'Violin 1', 'Violin 2'];
assert(part(PECHEURS, 'Bass') === 'Cello and Bass', 'Bass finds "Cello and Bass"');
assert(part(PECHEURS, 'Saxophone') === 'Tenor Saxophone', 'Saxophone ↔ "Tenor Saxophone"');

assert(part(['Score', 'Bassoon 1-2', 'Cello', 'Contrabass', 'Horn 1-2'], 'Bass') === 'Contrabass', 'Bass ↔ "Contrabass"');

// A card with no string bass part: a Bass player is handed nothing, not a low brass or bassoon book.
const POLOVTSIAN = ['Full Score', 'Acoustic Guitar', 'Bass Trombone', 'Bassoon', 'B♭ Trumpet', 'Piano',
  'Tenor Saxophone', 'Tenor Trombone', 'Triangle, Xylophone', 'Viola', 'Violin 1', 'Violin 2', 'Violoncello 1',
  'Violoncello 2', 'Violoncello 3', 'Xylophone'];
assert(part(POLOVTSIAN, 'Bass') === undefined, 'no bass part: Bass gets nothing, never "Bass Trombone"');
assert(part(POLOVTSIAN, 'Cello') === 'Violoncello 1', 'Cello ↔ "Violoncello 1" (the end of a longer word)');
assert(part(POLOVTSIAN, 'Bassoon') === 'Bassoon', 'Bassoon finds its own book');
assert(part(['Score', 'Bassoon', 'Trombone 1', 'Tuba', 'Viola 1'], 'Bass') === undefined, 'Bass is not "Bassoon"');

// The bassoonist's side: a "Bass" link listed before the bassoon books used to win.
const ALPHA = ['Score', 'Bass', 'Bassoon 1', 'Bassoon 2', 'Cello', 'Percussion 1 (Snare Drum, Bass Drum, Crash Cymbals)'];
assert(part(ALPHA, 'Bassoon') === 'Bassoon 1', 'Bassoon is not handed the string Bass book');
assert(part(ALPHA, 'Bass') === 'Bass', 'the exact name still wins');
assert(part(['Score', 'Bass', 'Cello', 'Viola'], 'Bassoon') === undefined, 'no bassoon part: Bassoon gets nothing');
assert(part(['Score', 'Bass', 'Trombone 1', 'Bass Trombone, Tuba'], 'Bass Trombone') !== 'Bass',
  'a bass trombonist is never handed the string Bass book');

// The other half (2026-12-08): a two-word instrument is not its last word either.
// A trombonist is not handed "Bass Trombone", a horn player not "English Horn".
// AISO's four pairs (`PAIR`, src/shared/memberView.ts) plus Bass Trumpet. Ordered
// like Nessun dorma's card, where the first match used to win:
const NESSUN = ['Bass Clarinet', 'Bass Trombone (Tuba)', 'Bass', 'Clarinet 1', 'English Horn', 'Horn 1', 'Trombone 1'];
assert(part(NESSUN, 'Clarinet') === 'Clarinet 1', 'Clarinet skips "Bass Clarinet"');
assert(part(NESSUN, 'Horn') === 'Horn 1', 'Horn skips "English Horn"');
assert(part(NESSUN, 'Trombone') === 'Trombone 1', 'Trombone skips "Bass Trombone (Tuba)"');
assert(part(NESSUN, 'Tuba') === 'Bass Trombone (Tuba)', 'Tuba still finds the book that names it');
assert(part(POLOVTSIAN, 'Trombone') === 'Tenor Trombone', 'Trombone skips "Bass Trombone" for "Tenor Trombone"');
assert(part(POLOVTSIAN, 'Bass Trombone') === 'Bass Trombone', 'a bass trombonist keeps their own book');
assert(part(['Score', 'Bass', 'Trombone 1', 'Bass Trombone, Tuba'], 'Tuba') === 'Bass Trombone, Tuba',
  'Tuba ↔ "Bass Trombone, Tuba"');
assert(part(['Score', 'Bass Drum', 'Snare Drum'], 'Drum') === 'Snare Drum', 'Drum skips "Bass Drum"');
assert(part(['Score', 'Oboe 1-2 and English Horn', 'Horn 1-2'], 'English Horn') === 'Oboe 1-2 and English Horn',
  'English Horn finds the oboe book that names it');
// Korngold's Glück set lists its bass trumpet book ahead of its trumpet book.
assert(part(['Score', 'Bass Trumpet in C', 'Trombone 3', 'Trumpet in C'], 'Trumpet') === 'Trumpet in C',
  'Trumpet skips "Bass Trumpet in C"');
// And the other way round: the two-word player is not handed the one-word book.
assert(part(['Score', 'Horn 1', 'Oboe 1'], 'English Horn') === undefined, 'English Horn is never handed a Horn book');

// The AISO launch review (2026-12): AISO's matcher now asks this same rule
// (src/shared/instrumentName.ts), which gained Alto Flute, Bass Flute, Piccolo
// Trumpet, Contrabassoon and Double Bassoon as instruments of their own.
assert(part(['Score', 'Alto Flute', 'Bass Flute', 'Flute 1'], 'Flute') === 'Flute 1', 'Flute skips "Alto Flute" and "Bass Flute"');
assert(part(['Score', 'Flute 1', 'Oboe 1'], 'Alto Flute') === undefined, 'an alto flutist is never handed a Flute book');
assert(part(['Score', 'Alto Flute', 'Alto Saxophone'], 'Saxophone') === 'Alto Saxophone', 'Saxophone skips "Alto Flute"');
assert(part(['Score', 'Bass Flute', 'Basses'], 'Bass') === 'Basses', 'Bass skips "Bass Flute"');
assert(part(['Score', 'Piccolo Trumpet', 'Trumpet 1'], 'Trumpet') === 'Trumpet 1', 'Trumpet skips "Piccolo Trumpet"');
assert(part(['Score', 'Piccolo Trumpet', 'Flute 2 / Piccolo'], 'Piccolo') === 'Flute 2 / Piccolo', 'Piccolo skips "Piccolo Trumpet"');
assert(part(['Score', 'Contrabassoon', 'Double Bassoon', 'Bassoon 1-2'], 'Bassoon') === 'Bassoon 1-2', 'Bassoon skips "Contrabassoon" and "Double Bassoon"');
assert(part(['Score', 'Bassoon 1-2', 'Bass'], 'Contrabassoon') === undefined, 'a contrabassoonist is never handed a Bassoon or Bass book');
assert(part(['Score', 'Horn in F 1', 'Clarinet in B♭ 1'], 'Clarinet') === 'Clarinet in B♭ 1', 'Clarinet skips "Horn in F 1"');

// Grant, 2026-12-08: "Trombone 3 is always Bass Trombone, 100% of the time."
assert(part(BATTLE_HYMN, 'Bass Trombone') === 'Trombone 3', 'Bass Trombone ↔ "Trombone 3"');
assert(part(['Score', 'Trombone 1', 'Trombone 2', 'Trombone 3'], 'Bass Trombone') === 'Trombone 3',
  'the bass trombonist gets Trombone 3, not the first trombone book');
assert(part(['Score', 'Trombone 3', 'Trombone 1'], 'Trombone') === 'Trombone 1', 'a trombonist is not handed Trombone 3');
assert(part(['Score', 'Trombone 1', 'Bass Trombone'], 'Trombone 3') === 'Bass Trombone', 'Trombone 3 ↔ "Bass Trombone"');
// Tchaikovsky 5's one low brass book carries Trombone 3, so it is the bass trombonist's too.
assert(part(['Score', 'Trombone 1, 2, 3 and Tuba', 'Trumpet 1'], 'Bass Trombone') === 'Trombone 1, 2, 3 and Tuba',
  'a book that carries Trombone 3 is the bass trombonist\'s');
assert(part(['Score', 'Trombone 1, 2, 3 and Tuba', 'Trumpet 1'], 'Trombone') === 'Trombone 1, 2, 3 and Tuba',
  'and still the trombonists\'');

// Plurals and doubling notes on real labels.
assert(part(['Score', 'Bassoons 1, 2', 'Cellos and Basses'], 'Bass') === 'Cellos and Basses', 'plural "Basses"');
assert(part(['Score', 'Bassoons 1, 2', 'Cellos and Basses'], 'Bassoon') === 'Bassoons 1, 2', 'plural "Bassoons"');
assert(part(['Score', 'Bassoon', 'Bass (doubles Cello)'], 'Bass') === 'Bass (doubles Cello)', 'a doubling note');
assert(part(['Score', 'Bassoon 1', 'Bass — 1a–1b Prélude & Aragonaise'], 'Bass') === 'Bass — 1a–1b Prélude & Aragonaise',
  'a movement note after a dash');
assert(part(['Score', ''], 'Viola') === undefined, 'an empty label matches no one');

console.log('partForInstrument: all checks pass');
