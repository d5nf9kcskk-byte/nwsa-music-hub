/**
 * Writes src/director/member/stamps.ts: the reader's stamps (#reader-stamp-tray), the musical signs as the outlines of
 * the Bravura font (Steinberg, SIL Open Font License 1.1, public/bravura-OFL.txt), the rest as words.
 *
 *   node scripts/gen-stamps.cjs <bravura.otf> <bravura_metadata.json> <opentype.js> src/director/member/stamps.ts
 *
 * Bravura.otf and its metadata come from the Bravura release (github.com/steinbergmedia/bravura, or the npm package
 * @vexflow-fonts/bravura); opentype.js from npm (2.x). Nothing here is a dependency of the app: run it only to add a
 * stamp. Each glyph's box is checked against SMuFL's own metadata, so a wrong code point refuses to write.
 * A stamp's id is STORED on marks: never rename or remove one; a new stamp goes at the end of its group.
 */
const fs = require('fs');
const [otfPath, metaPath, otPath, outPath] = process.argv.slice(2);
if (!outPath) throw new Error('usage: node scripts/gen-stamps.cjs <bravura.otf> <metadata.json> <opentype.js> <out.ts>');
const ot = require(require('path').resolve(otPath));
const buf = fs.readFileSync(otfPath);
const font = ot.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
// [id, name, category, smufl name + codepoint | {t: words} | {draw}]
const S = (name, cp) => ({ smufl: name, cp });
const T = t => ({ t });
const L = [
  // Dynamics (the first six ids were stored before this list: never rename one)
  ['pp', 'Pianissimo', 'dyn', S('dynamicPP', 0xE52B)], ['p', 'Piano', 'dyn', S('dynamicPiano', 0xE520)], ['mp', 'Mezzo piano', 'dyn', S('dynamicMP', 0xE52C)],
  ['mf', 'Mezzo forte', 'dyn', S('dynamicMF', 0xE52D)], ['f', 'Forte', 'dyn', S('dynamicForte', 0xE522)], ['ff', 'Fortissimo', 'dyn', S('dynamicFF', 0xE52F)],
  ['ppp', 'Pianississimo', 'dyn', S('dynamicPPP', 0xE52A)], ['fff', 'Fortississimo', 'dyn', S('dynamicFFF', 0xE530)], ['fp', 'Forte-piano', 'dyn', S('dynamicFortePiano', 0xE534)],
  ['sf', 'Sforzando (sf)', 'dyn', S('dynamicSforzando1', 0xE536)], ['sfz', 'Sforzato (sfz)', 'dyn', S('dynamicSforzato', 0xE539)], ['sffz', 'Sforzatissimo (sffz)', 'dyn', S('dynamicSforzatoFF', 0xE53B)],
  ['sfp', 'Sforzando-piano', 'dyn', S('dynamicSforzandoPiano', 0xE537)], ['fz', 'Forzando', 'dyn', S('dynamicForzando', 0xE535)], ['rf', 'Rinforzando (rf)', 'dyn', S('dynamicRinforzando1', 0xE53C)],
  ['rfz', 'Rinforzando (rfz)', 'dyn', S('dynamicRinforzando2', 0xE53D)], ['n', 'Niente', 'dyn', S('dynamicNiente', 0xE526)],
  ['cresc', 'Crescendo (words)', 'dyn', T('cresc.')], ['dim', 'Diminuendo (words)', 'dyn', T('dim.')], ['decresc', 'Decrescendo (words)', 'dyn', T('decresc.')],
  ['sub', 'Subito', 'dyn', T('sub.')], ['poco', 'Poco', 'dyn', T('poco')], ['molto', 'Molto', 'dyn', T('molto')], ['espr', 'Espressivo', 'dyn', T('espr.')], ['dolce', 'Dolce', 'dyn', T('dolce')],
  // Articulations and fermatas
  ['acc', 'Accent', 'art', S('articAccentAbove', 0xE4A0)], ['stac', 'Staccato', 'art', S('articStaccatoAbove', 0xE4A2)], ['ten', 'Tenuto', 'art', S('articTenutoAbove', 0xE4A4)],
  ['marc', 'Marcato', 'art', S('articMarcatoAbove', 0xE4AC)], ['stacc', 'Staccatissimo', 'art', S('articStaccatissimoAbove', 0xE4A6)], ['wedge', 'Staccatissimo wedge', 'art', S('articStaccatissimoWedgeAbove', 0xE4A8)],
  ['accst', 'Accent and staccato', 'art', S('articAccentStaccatoAbove', 0xE4B0)], ['port', 'Portato (louré)', 'art', S('articTenutoStaccatoAbove', 0xE4B2)], ['tenacc', 'Tenuto and accent', 'art', S('articTenutoAccentAbove', 0xE4B4)],
  ['stress', 'Stress', 'art', S('articStressAbove', 0xE4B6)], ['ferm', 'Fermata', 'art', S('fermataAbove', 0xE4C0)], ['fermb', 'Fermata below', 'art', S('fermataBelow', 0xE4C1)],
  ['ferms', 'Short fermata', 'art', S('fermataShortAbove', 0xE4C4)], ['ferml', 'Long fermata', 'art', S('fermataLongAbove', 0xE4C6)],
  // Bowings and string marks
  ['down', 'Down-bow', 'str', S('stringsDownBow', 0xE610)], ['up', 'Up-bow', 'str', S('stringsUpBow', 0xE612)], ['harm', 'Harmonic', 'str', S('stringsHarmonic', 0xE614)],
  ['thumb', 'Thumb position', 'str', S('stringsThumbPosition', 0xE624)], ['snap', 'Snap pizzicato', 'str', S('pluckedSnapPizzicatoAbove', 0xE631)], ['lhpizz', 'Left-hand pizzicato', 'str', S('pluckedLeftHandPizzicato', 0xE633)],
  ['pizz', 'Pizzicato', 'str', T('pizz.')], ['arco', 'Arco', 'str', T('arco')], ['colleg', 'Col legno', 'str', T('col legno')], ['pont', 'Sul ponticello', 'str', T('sul pont.')],
  ['tasto', 'Sul tasto', 'str', T('sul tasto')], ['ord', 'Ordinario', 'str', T('ord.')], ['div', 'Divisi', 'str', T('div.')], ['unis', 'Unison', 'str', T('unis.')],
  ['consord', 'Con sordino', 'str', T('con sord.')], ['senza', 'Senza sordino', 'str', T('senza sord.')], ['spicc', 'Spiccato', 'str', T('spicc.')], ['trem', 'Tremolo (words)', 'str', T('trem.')],
  ['gliss', 'Glissando', 'str', T('gliss.')], ['s1', 'String I', 'str', T('I')], ['s2', 'String II', 'str', T('II')], ['s3', 'String III', 'str', T('III')], ['s4', 'String IV', 'str', T('IV')],
  // Fingering
  ['0', 'Open string', 'fing', S('fingering0', 0xED10)], ['1', 'First finger', 'fing', S('fingering1', 0xED11)], ['2', 'Second finger', 'fing', S('fingering2', 0xED12)],
  ['3', 'Third finger', 'fing', S('fingering3', 0xED13)], ['4', 'Fourth finger', 'fing', S('fingering4', 0xED14)], ['5', 'Fifth finger', 'fing', S('fingering5', 0xED15)],
  ['thumbf', 'Thumb', 'fing', S('fingeringTUpper', 0xED16)],
  // Breath and caesura
  ['br', 'Breath mark', 'br', S('breathMarkComma', 0xE4CE)], ['tick', 'Breath mark (tick)', 'br', S('breathMarkTick', 0xE4CF)], ['caes', 'Caesura', 'br', S('caesura', 0xE4D1)],
  ['caess', 'Short caesura', 'br', S('caesuraShort', 0xE4D3)], ['caesc', 'Curved caesura', 'br', S('caesuraCurved', 0xE4D4)],
  // Accidentals
  ['flat', 'Flat', 'acc', S('accidentalFlat', 0xE260)], ['nat', 'Natural', 'acc', S('accidentalNatural', 0xE261)], ['sharp', 'Sharp', 'acc', S('accidentalSharp', 0xE262)],
  ['dsharp', 'Double sharp', 'acc', S('accidentalDoubleSharp', 0xE263)], ['dflat', 'Double flat', 'acc', S('accidentalDoubleFlat', 0xE264)],
  // Clefs
  ['gclef', 'Treble clef', 'clef', S('gClef', 0xE050)], ['fclef', 'Bass clef', 'clef', S('fClef', 0xE062)], ['cclef', 'C clef (alto, tenor)', 'clef', S('cClef', 0xE05C)],
  ['gclef8', 'Treble clef, an octave down', 'clef', S('gClef8vb', 0xE052)], ['perc', 'Percussion clef', 'clef', S('unpitchedPercussionClef1', 0xE069)],
  // Ornaments and tremolo
  ['tr', 'Trill', 'orn', S('ornamentTrill', 0xE566)], ['turn', 'Turn', 'orn', S('ornamentTurn', 0xE567)], ['iturn', 'Inverted turn', 'orn', S('ornamentTurnInverted', 0xE568)],
  ['mord', 'Mordent', 'orn', S('ornamentMordent', 0xE56D)], ['umord', 'Upper mordent', 'orn', S('ornamentShortTrill', 0xE56C)],
  ['trem1', 'Tremolo, one stroke', 'orn', S('tremolo1', 0xE220)], ['trem2', 'Tremolo, two strokes', 'orn', S('tremolo2', 0xE221)], ['trem3', 'Tremolo, three strokes', 'orn', S('tremolo3', 0xE222)],
  // Tempo
  ['rit', 'Ritardando', 'tempo', T('rit.')], ['rall', 'Rallentando', 'tempo', T('rall.')], ['accel', 'Accelerando', 'tempo', T('accel.')], ['atempo', 'A tempo', 'tempo', T('a tempo')],
  ['tempo1', 'Tempo primo', 'tempo', T('Tempo I')], ['allarg', 'Allargando', 'tempo', T('allarg.')], ['meno', 'Meno mosso', 'tempo', T('meno mosso')], ['piu', 'Più mosso', 'tempo', T('più mosso')],
  ['string', 'Stringendo', 'tempo', T('string.')], ['rubato', 'Rubato', 'tempo', T('rubato')],
  ['in1', 'In one', 'tempo', T('in 1')], ['in2', 'In two', 'tempo', T('in 2')], ['in3', 'In three', 'tempo', T('in 3')], ['in4', 'In four', 'tempo', T('in 4')], ['in6', 'In six', 'tempo', T('in 6')],
  ['qn', 'Quarter note', 'tempo', S('metNoteQuarterUp', 0xECA5)], ['hn', 'Half note', 'tempo', S('metNoteHalfUp', 0xECA3)], ['en', 'Eighth note', 'tempo', S('metNote8thUp', 0xECA7)],
  ['common', 'Common time', 'tempo', S('timeSigCommon', 0xE08A)], ['cut', 'Cut time', 'tempo', S('timeSigCutCommon', 0xE08B)],
  // Repeats and navigation
  ['segno', 'Segno', 'nav', S('segno', 0xE047)], ['coda', 'Coda', 'nav', S('coda', 0xE048)], ['rep1', 'Repeat the last bar', 'nav', S('repeat1Bar', 0xE500)],
  ['rep2', 'Repeat the last two bars', 'nav', S('repeat2Bars', 0xE501)], ['va', 'Octave up (8va)', 'nav', S('ottavaAlta', 0xE511)], ['vb', 'Octave down (8vb)', 'nav', S('ottavaBassaVb', 0xE51C)],
  ['ma', 'Two octaves up (15ma)', 'nav', S('quindicesimaAlta', 0xE515)], ['ds', 'Dal segno', 'nav', T('D.S.')], ['dc', 'Da capo', 'nav', T('D.C.')], ['alcoda', 'Al coda', 'nav', T('al Coda')],
  ['tocoda', 'To coda', 'nav', T('To Coda')], ['fine', 'Fine', 'nav', T('Fine')], ['vs', 'Volti subito', 'nav', T('V.S.')], ['attacca', 'Attacca', 'nav', T('attacca')], ['segue', 'Segue', 'nav', T('segue')],
  ['slash', 'Slash (keep time)', 'nav', S('noteheadSlashHorizontalEnds', 0xE101)],
  // Cues and reminders
  ['glasses', 'Glasses: watch here', 'cue', { draw: 'glasses' }], ['watch', 'Watch (words)', 'cue', T('watch')], ['look', 'Look up', 'cue', T('look up')], ['listen', 'Listen', 'cue', T('listen')],
  ['cue', 'Cue', 'cue', T('cue')], ['solo', 'Solo', 'cue', T('solo')], ['tutti', 'Tutti', 'cue', T('tutti')], ['a2', 'A due', 'cue', T('a2')], ['first', 'First player', 'cue', T('1.')],
  ['second', 'Second player', 'cue', T('2.')], ['play', 'Play', 'cue', T('play')], ['tacet', 'Tacet', 'cue', T('tacet')], ['bang', 'Attention', 'cue', T('!')], ['ask', 'Question', 'cue', T('?')],
  // Brass, winds, keys and percussion
  ['closed', 'Closed (stopped)', 'other', S('brassMuteClosed', 0xE5E5)], ['open', 'Open', 'other', S('brassMuteOpen', 0xE5E7)], ['ped', 'Pedal', 'other', S('keyboardPedalPed', 0xE650)],
  ['pedup', 'Pedal up', 'other', S('keyboardPedalUp', 0xE655)], ['xhead', 'X notehead', 'other', S('noteheadXBlack', 0xE0A9)], ['mute', 'Mute', 'other', T('mute')], ['muteoff', 'Open (words)', 'other', T('open')],
  ['stopped', 'Stopped (words)', 'other', T('stopped')], ['bells', 'Bells up', 'other', T('bells up')], ['lv', 'Let vibrate', 'other', T('l.v.')], ['damp', 'Damp', 'other', T('damp')],
  ['flz', 'Flutter-tongue', 'other', T('flz.')], ['muta', 'Muta (change)', 'other', T('muta')],
  // Guitar (#reader-guitar): a chord box to fill with dots, string numbers, strums and the usual words
  ['fret6', 'Chord box, six strings', 'gtr', S('fretboard6StringNut', 0xE857)], ['fret6u', 'Chord box, up the neck', 'gtr', S('fretboard6String', 0xE856)],
  ['fret4', 'Chord box, four strings', 'gtr', S('fretboard4StringNut', 0xE853)], ['fdot', 'Finger dot', 'gtr', S('fretboardFilledCircle', 0xE858)],
  ['fmute', 'String not played', 'gtr', S('fretboardX', 0xE859)], ['fopen', 'Open string (box)', 'gtr', S('fretboardO', 0xE85A)],
  ['g1', 'String 1', 'gtr', S('guitarString1', 0xE834)], ['g2', 'String 2', 'gtr', S('guitarString2', 0xE835)], ['g3', 'String 3', 'gtr', S('guitarString3', 0xE836)],
  ['g4', 'String 4', 'gtr', S('guitarString4', 0xE837)], ['g5', 'String 5', 'gtr', S('guitarString5', 0xE838)], ['g6', 'String 6', 'gtr', S('guitarString6', 0xE839)],
  ['strumd', 'Strum down', 'gtr', S('guitarStrumDown', 0xE847)], ['strumu', 'Strum up', 'gtr', S('guitarStrumUp', 0xE846)],
  ['lhtap', 'Left-hand tapping', 'gtr', S('guitarLeftHandTapping', 0xE840)], ['rhtap', 'Right-hand tapping', 'gtr', S('guitarRightHandTapping', 0xE841)],
  ['swell', 'Volume swell', 'gtr', S('guitarVolumeSwell', 0xE845)], ['tab', 'Tab clef', 'gtr', S('6stringTabClef', 0xE06D)],
  ['pm', 'Palm mute', 'gtr', T('P.M.')], ['letring', 'Let ring', 'gtr', T('let ring')], ['capo', 'Capo', 'gtr', T('capo')], ['hammer', 'Hammer-on', 'gtr', T('H')],
  ['pulloff', 'Pull-off', 'gtr', T('P')], ['slide', 'Slide', 'gtr', T('sl.')], ['barre', 'Barré', 'gtr', T('barré')], ['nharm', 'Natural harmonic', 'gtr', T('N.H.')],
  ['aharm', 'Artificial harmonic', 'gtr', T('A.H.')], ['rasg', 'Rasgueado', 'gtr', T('rasg.')], ['vib', 'Vibrato', 'gtr', T('vib.')],
];
const ids = new Set();
for (const [id] of L) { if (ids.has(id)) throw new Error('dup ' + id); ids.add(id); }
const R = v => Math.round(v);
// The path of a glyph, in thousandths of an em, y down, centred on its box; and the box.
function glyph(name, cp) {
  const g = font.charToGlyph(String.fromCodePoint(cp));
  if (!g || g.unicode !== cp) throw new Error('no glyph ' + name);
  const bb = g.getBoundingBox(), m = meta.glyphBBoxes[name];
  const want = [m.bBoxSW[0], m.bBoxSW[1], m.bBoxNE[0], m.bBoxNE[1]].map(v => R(v * 250));
  const got = [bb.x1, bb.y1, bb.x2, bb.y2].map(R);
  if (want.join() !== got.join()) throw new Error(`${name} U+${cp.toString(16)}: box ${got} is not ${want}`);
  const cx = (bb.x1 + bb.x2) / 2, cy = (bb.y1 + bb.y2) / 2;
  let d = '';
  for (const c of g.path.commands) {
    const pt = (x, y) => `${R(x - cx)},${R(cy - y)}`;
    if (c.type === 'M') d += 'M' + pt(c.x, c.y);
    else if (c.type === 'L') d += 'L' + pt(c.x, c.y);
    else if (c.type === 'Q') d += 'Q' + pt(c.x1, c.y1) + ' ' + pt(c.x, c.y);
    else if (c.type === 'C') d += 'C' + pt(c.x1, c.y1) + ' ' + pt(c.x2, c.y2) + ' ' + pt(c.x, c.y);
    else if (c.type === 'Z') d += 'Z';
  }
  return { d, w: R(bb.x2 - bb.x1), h: R(bb.y2 - bb.y1) };
}
// Glasses, drawn here: two rings and a bridge, each ring an outer circle and an inner one the other way round.
function glasses() {
  const K = 0.5522847498, out = [];
  const circle = (x, y, r, back) => {
    const k = K * r;
    const pts = back
      ? [[x + r, y], [x + r, y + k, x + k, y + r, x, y + r], [x - k, y + r, x - r, y + k, x - r, y], [x - r, y - k, x - k, y - r, x, y - r], [x + k, y - r, x + r, y - k, x + r, y]]
      : [[x + r, y], [x + r, y - k, x + k, y - r, x, y - r], [x - k, y - r, x - r, y - k, x - r, y], [x - r, y + k, x - k, y + r, x, y + r], [x + k, y + r, x + r, y + k, x + r, y]];
    out.push('M' + pts[0].map(R).join(','));
    for (const p of pts.slice(1)) out.push('C' + [p[0], p[1]].map(R).join(',') + ' ' + [p[2], p[3]].map(R).join(',') + ' ' + [p[4], p[5]].map(R).join(','));
    out.push('Z');
  };
  circle(-260, 40, 200, false); circle(-260, 40, 150, true);
  circle(260, 40, 200, false); circle(260, 40, 150, true);
  // The bridge: an arch from ring to ring.
  out.push('M-70,-10C-40,-70 40,-70 70,-10L70,30C40,-20 -40,-20 -70,30Z');
  return { d: out.join(''), w: 920, h: 400 };
}
const rows = L.map(([id, name, cat, k]) => {
  const base = `id: ${JSON.stringify(id)}, name: ${JSON.stringify(name)}, cat: ${JSON.stringify(cat)}`;
  if (k.t) return `  { ${base}, t: ${JSON.stringify(k.t)} },`;
  const g = k.draw ? glasses() : glyph(k.smufl, k.cp);
  return `  { ${base}, w: ${g.w}, h: ${g.h}, d: ${JSON.stringify(g.d)} },`;
});
const out = `/**
 * The stamps (#reader-stamps, #reader-stamp-tray): GENERATED by the script named below; do not edit by hand.
 *
 * A stamp is drawn from its path (\`d\`): thousandths of an em, y down, centred on the box it fills, \`w\` by \`h\`.
 * The musical signs are the outlines of the Bravura font's glyphs (SMuFL), drawn as paths, so they look engraved
 * on every device and print the same on the office's batch (no font file is loaded anywhere). A stamp with \`t\` is
 * words, set in italic. The glasses are drawn here.
 *
 * Bravura: Copyright 2019 Steinberg Media Technologies GmbH (http://www.steinberg.net/), with Reserved Font Name
 * "Bravura". Licensed under the SIL Open Font License 1.1 (public/bravura-OFL.txt). Version ${meta.fontVersion}.
 *
 * The ids are STORED on marks: never rename or remove one. A new stamp goes at the end of its group.
 * Generated by scripts/gen-stamps.cjs from the Bravura OTF and its metadata (bounding boxes checked against SMuFL's).
 * Imports nothing and runs nothing: markings.ts imports it, and it loads in plain Node.
 */
export type StampCat = 'dyn' | 'art' | 'str' | 'fing' | 'br' | 'acc' | 'clef' | 'orn' | 'tempo' | 'nav' | 'cue' | 'other' | 'gtr';
export interface StampDef { id: string; name: string; cat: StampCat; t?: string; w?: number; h?: number; d?: string }
export const STAMPS: readonly StampDef[] = [
${rows.join('\n')}
];
`;
fs.writeFileSync(outPath, out);
console.log('stamps', L.length, 'bytes', out.length);
