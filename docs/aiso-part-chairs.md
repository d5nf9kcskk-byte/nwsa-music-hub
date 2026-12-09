# AISO New Year's Concert 2027-01-03: the chairs each part book carries

Written 2026-12-08 for Personnel → a concert → Parts (#part-assignment, per-chair work).
Read only from `~/Documents/Sheet Music/<Composer>/<Piece>/` (`final/manifest.json` or `parts/manifest.json`,
`PIECE_STATUS.md`, `ACQUISITION.md`). The posted cards' `memberParts` were read back sha256-equal to these
manifests on 2026-12-08, so the labels below are the live labels. The concert's piece list is the 20 `ny27-`
cards (Antiquario `2026-12-06_AISO-Dr-Song-reconciliation.md`); the Hub itself was not read in this session.

**The rule.** A book's chairs come from its label: each number names a chair ("Flute 1-2" = Flute 1 + Flute 2,
"Horn 1-3" = Horn 1 + Horn 3, "Horn 1-2-3" = three chairs). A label with no number is one chair. A parenthesis
names what the book is or doubles, not another chair ("Flute 2 (Clarinet)" = Flute 2; "Bass Trombone (Tuba)" =
one chair). Strings are one section row each, never split. Only the rows marked **override** need data the label
does not hold.

Daniels shorthand: winds — brass — percussion — keyboards/harp — strings. `+pic` = a separate piccolo player.

| # | Piece (card) | Books | Chairs that a book shares (all others: one book = one chair) | Daniels (proposed) | Source |
|---|---|---|---|---|---|
| 1 | Festive Overture (`ny27-festive-overture`) | 32 | none: every wind and brass book is one chair | 2+pic 3 3 2+cbn — 4 3 3 1 — tmp+3 — str | score + ACQUISITION § VERSION (banda not delivered, not counted) |
| 2 | Choral Pieces with Piano and Guzheng | 0 | tacet, no chairs | — | card `tacet: true` |
| 3 | Thunder and Lightning (`ny27-thunder-and-lightning`) | 26 | none. "Flute" is one chair (the edition has one Flute book and a separate Piccolo) | 1+pic 2 2 2 — 4 2 3 0 — tmp+3 — str | score |
| 4 | Dance of the Yao People (`ny27-yao-dance`) | 20 | Flute 1-2 → Fl 1, Fl 2 · Oboe 1-2 → Ob 1, Ob 2 · Clarinet 1-2 → Cl 1, Cl 2 · Bassoon 1-2 → Bn 1, Bn 2 · Horn 1-3 → Hn 1, Hn 3 · Horn 2-4 → Hn 2, Hn 4 · Trumpet 1-2 → Tp 1, Tp 2 · Trombone 1-2 → Tb 1, Tb 2 | 2+pic 2 2 2 — 4 2 3 1 — tmp+3 — str | score (books "1&2", "1&3" as printed) |
| 5 | Memory (`ny27-memory`) | 22 | Oboe 1-2 → Ob 1, Ob 2 · Bassoon 1-2-3 → Bn 1, Bn 2, Bn 3 · Horn 1-2 → Hn 1, Hn 2 · Horn 3-4 → Hn 3, Hn 4. "Flute 2 (Clarinet)" is the Flute 2 chair (Reed 4, doubles clarinet). Piano-Vocal is one chair | 2[1.2/cl] 2 2 3 — 4 3 2 0 — tmp+2 — pf — str | parts + piano-vocal score |
| 6 | I Love You, China (`ny27-i-love-you-china`) | 27 | none | 2 2 2 2 — 4 3 3 0 — tmp+1 — hp, pf — str | score |
| 7 | Zigeunerweisen (`ny27-zigeunerweisen`) | 19 | none. "Timpani and Percussion (Triangle)" is one player | 2 2 2 2 — 2 2 0 0 — tmp/tri — str; solo vn | score |
| 8 | Tico-Tico no Fubá (`ny27-tico-tico`) | 27 of 31 | none. **Not posted** (missing from the source): Bassoon 3, Horn 1, Horn 2, Horn 3, so those chairs have no book yet | 2+pic 3 2+bcl 3 — 4 3 2+btbn 0 — 4perc (perc 1 incl. tmp) — str | score p. 2 |
| 9 | A Fifth of Beethoven (`ny27-fifth-of-beethoven`) | 22 | Flute 1-2 → Fl 1, Fl 2 · Oboe 1-2 → Ob 1, Ob 2 · Clarinet 1-2 → Cl 1, Cl 2 · Bassoon 1-2 → Bn 1, Bn 2 · Horn 1-2 → Hn 1, Hn 2 · Horn 3-4 → Hn 3, Hn 4 · Trumpet 1-2-3 → Tp 1, Tp 2, Tp 3 · Trombone 1-2 → Tb 1, Tb 2 | 2 2 2 2 — 4 3 2+btbn 1 — tmp, drum set, perc — e.gtr, e.bass, e.pf, org — str | score (22 rows = 22 books) |
| 10 | Gospel Choir with Piano | 0 | tacet, no chairs | — | card `tacet: true` |
| 11 | Granada, arr. Tacca (`ny27-granada`) | 18 | Flute 1-2 → Fl 1, Fl 2 · Trombone 1-2 → Tb 1, Tb 2. "Oboe" one chair | 2 1 2 0 — 3 3 2 0 — tmp, perc — str; solo accordion | **inferred**: no score exists in any file; from the parts |
| 12 | Csárdás, arr. Corozine (`ny27-czardas`) | 21 | Oboe 1-2 → Ob 1, Ob 2 · Clarinet 1-3 → Cl 1, Cl 3 · Bassoon 1-3 → Bn 1, Bn 3 · Horn 1-3 → Hn 1, Hn 3 · Horn 2-4 → Hn 2, Hn 4 · Trumpet 1-2 → Tp 1, Tp 2 · Trombone 1-2 → Tb 1, Tb 2. "Cello" is the section (printed "Cello 1&2") | 2 2 3 3 — 4 2 3 0 — tmp+3 — str; solo accordion | **inferred**: no score; from the parts (printed "1&3") |
| 13 | Torna a Surriento (`ny27-torna-a-surriento`) | 19 | Flute 1-2 → Fl 1, Fl 2 · Oboe 1-2 → Ob 1, Ob 2 · Clarinet 1-2 → Cl 1, Cl 2 · Bassoon 1-2 → Bn 1, Bn 2 (relabelled from "Bassoon" 2026-12-08; two-note chords, bars 6-8, 30-34) · Horn 1-2-3 → Hn 1, Hn 2, Hn 3 · Trumpet 1-2-3 → Tp 1, Tp 2, Tp 3 · Trombone 1-2-3 → Tb 1, Tb 2, Tb 3. Voice one chair | 2 2 2 2 — 3 3 3 1 — tmp+3 — hp — str; voice | score (card corrected 2026-12-02) |
| 14 | Romanian Spring (`ny27-romanian-spring`) | 19 | Flute 1-2 → Fl 1, Fl 2 · Oboe 1-2 → Ob 1, Ob 2 · Clarinet 1-2 → Cl 1, Cl 2 · Horn 1-2 → Hn 1, Hn 2 · Horn 3-4 → Hn 3, Hn 4 · Trumpet 1-2 → Tp 1, Tp 2 · Trombone 1-2 → Tb 1, Tb 2. "Bassoon" one chair | 2+pic 2 2 1 — 4 2 2+btbn 0 — tmp+3 — str | score (19 staves; a single "Bassoon" staff where every pair says "1.2"; the book checked by eye 2026-12-08: single notes throughout, no chord, no a2 or divisi, so one player) |
| 15 | Song from a Secret Garden (`ny27-secret-garden`) | 9 | none | 1 1 0 0 — 1 0 0 0 — pf — str | score (no solo cello part exists in the set) |
| 16 | The Butterfly Lovers | 0 | not posted yet (`final/` empty, cut held for Dr. Song); when it is: 24 books, all one chair each, the book printed 小提琴 1 is the solo violin | 2 1 1 1 — 2 1 2 0 — tmp+3 — hp, pf — str; solo vn | score |
| 17 | Sunset Accompanies Me Home | 0 | tacet, no chairs | — | card `tacet: true` |
| 18 | Love Within | 0 | tacet, no chairs | — | card `tacet: true` |
| 19 | Sky Full of Stars (`ny27-sky-full-of-stars`) | 13 | none. "Choir (SATB)" is the choir, not a chair | 1 1 1 1 — 1 1 0 0 — timp — mixed choir — str | score (card already says this) |
| 20 | Nessun dorma (`ny27-nessun-dorma`) | 34 | none. "Trumpet 3 (Tromba Bassa)" = Tp 3; "Bass Trombone (Tuba)" one chair | 2+pic 2+ca 2+bcl 2+cbn — 4 3 3 1 — tmp+1 — 2hp, cel — str; tenor | score (card's line does not match the set: no ca, no cbn, 3 perc) |

## What this means for the data

- **A hyphen in a Bottega label is a list, never a range.** "Horn 1-3" is printed "Horn 1&3" (Yao, Csárdás) and
  means Horn 1 + Horn 3; "Horn 1-2-3" means three. Read every number as a chair and the 16 multi-chair labels on the
  posted cards give exactly the chairs above (checked by script against every manifest, 2026-12-08). Reading
  "1-3" as a range would hand Horn 2 and Horn 3 twice in Yao and Csárdás.
- **The one book that hid a chair is fixed:** Torna a Surriento's "Bassoon" carries Bassoon 1 and Bassoon 2. On
  Grant's word (2026-12-08) it was rebuilt with the header "BASSOON 1-2", renamed "Bassoon 1-2" in `final/` and the
  manifest, and the set cleared and re-posted on the Hub (20 files, `member-parts check` CONFIRMED, temporary key
  deleted and checked). Newzik synced the same day: "Bassoon 1-2" uploaded and read back; the old "Bassoon" book was then deleted in Newzik Web on Grant's word; Newzik lists 20 parts, the Hub's 20.
- **Granada's Flute 1-2 in Newzik is the whole book** (2026-12-08, on Grant's word): the old 2-page book was deleted in
  Newzik Web and the sync uploaded the Hub's 3-page book; read-back 18/18. Newzik and the Hub now hold the same Flute 1-2.
- **Csárdás in Newzik is Corozine's 21 only** (2026-12-08, on Grant's word): the withdrawn Abdelsalam six were deleted
  in Newzik Web and the sync uploaded the Hub's Violin 1, Violin 2 and Viola; read-back 21/21.
- **Inferred, no score:** Granada and Csárdás. Their chairs follow the printed book titles; recheck when Dr. Song
  sends a score.
- **Checked:** Romanian Spring's single "Bassoon" is one player (all 3 pages, bars 1-236: single notes only, no
  chord, no a2 or divisi mark).
- The `instrumentation` line is display only (`PublicPiece`, `copyRequest.partNotInPiece`). The column above is the
  proposed value per card; the live cards were not read here, so which ones differ is not yet known.

## The live cards, read and corrected 2026-12-08

Read with Grant's own `aiso` gcloud login over Firestore REST (no service-account key made). One concert,
`new-years-concert-2027`, carries all 20 `ny27-` cards; nothing else on the Hub has pieces. 13 of the 20
`instrumentation` lines already match the books (Festive Overture, Zigeunerweisen, Tico-Tico, Fifth of Beethoven,
Csárdás, Torna a Surriento, Romanian Spring, Sky Full of Stars, the four tacet cards, Butterfly Lovers not posted).
Seven do not. Staged, not written; card style kept (`3[1.2.pic]` = third player on piccolo, `/` = doubles):

| Card | Field | Live now | Proposed | Why |
|---|---|---|---|---|
| `ny27-thunder-and-lightning` | instrumentation | 2[1.2/pic] 2 2 2 — 4 2 3 1 — timp, 3perc — str | 2[1.pic] 2 2 2 — 4 2 3[1.2.btbn] 0 — timp, 3perc — str | one Flute book + its own Piccolo book (no doubling); one "Bass Trombone (Tuba)" book, no fourth low brass |
| `ny27-yao-dance` | instrumentation | 3[1.2.pic] 2 2 2 — 4 2 3 1 — timp, 3perc — hp (opt.), solo guzheng — str | 3[1.2.pic] 2 2 2 — 4 2 3 1 — timp, 3perc — str | no harp book; the guzheng music is a separate piece (Dr. Song) |
| `ny27-yao-dance` | percussion | Yao long drum (or bongos / high tom-toms), triangle, tambourine, cymbals, bass drum, xylophone | triangle, tambourine, cymbals | the three books the score has |
| `ny27-memory` | instrumentation | 2 2[1.2/eh] 2 2 — 4 3 3 1 — timp, 2perc — hp, pf/synth, e-bass (opt.) — str | 2[1.2/cl] 2 2 3 — 4 3 2 0 — timp, 2perc — pf — str | Flute 2 doubles clarinet; Bassoon 1-2-3; two trombones, no tuba; no harp or bass books. Oboe 1-2 book checked by eye 2026-12-08: no English horn change anywhere, only "unis. a2", "a2" and two-note chords at the end, so two oboes, no cor anglais |
| `ny27-memory` | percussion | suspended cymbal, glockenspiel (or vibraphone), wind chimes, drum kit (or tom-toms & bass drum) | drums, bells | the two percussion books as printed |
| `ny27-i-love-you-china` | instrumentation | 2[1.2/pic] 2[1.2/eh] 2 2 — 4 2 3 1 — timp, 2perc — hp — str | 2[1.2/pic] 2[1.2/eh] 2 2 — 4 3 3 0 — timp, perc — hp, pf — str | three trumpet books, no tuba, one percussion book (cymbals), a piano book. Piccolo / cor anglais doublings kept unchecked. **Checked afterwards (2026-12-08):** all four flute and oboe books, both pages each, by eye: treble clef and the same key throughout, no instrument change, no piccolo or cor anglais mark (only a2). So the doublings are wrong too; `2 2 2 2 — 4 3 3 0 — timp, perc — hp, pf — str` **written** 2026-12-08 on Grant's "Yes, write it" (instrumentation only, update-time precondition; read back, no other field changed) |
| `ny27-granada` | instrumentation | solo accordion | 2 1 2 0 — 3 3 2 0 — timp, perc — solo accordion — str | **inferred** from the 18 books; no score |
| `ny27-secret-garden` | instrumentation | solo cello, piano | 1 1 0 0 — 1 0 0 0 — solo cello, pf — str | flute, oboe, horn, piano and strings books; the solo cello part is still missing |
| `ny27-nessun-dorma` | instrumentation | 3[1.2.3/pic] 2 3[1.2.3/bcl] 2 — 4 3 3 1 — timp, 3perc — 2hp, cel — str | 3[1.2.pic] 3[1.2.eh] 3[1.2.bcl] 3[1.2.cbn] — 4 3 3 1 — timp, perc — 2hp, cel — str | own Piccolo, English Horn, Bass Clarinet, Contrabassoon books; one percussion book |
| `ny27-nessun-dorma` | percussion | triangle, glockenspiel, tam-tam, bass drum | bass drum, gong | the one percussion book |

**Written 2026-12-08 15:57 UTC** on Grant's "Yes, write all 10": one Firestore commit, ten field updates on seven
cards, each with the update-time precondition of the read. Read back: exactly these ten fields changed on the 20
cards, nothing else.
