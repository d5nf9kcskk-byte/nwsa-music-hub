/**
 * Players' marks on parts (#reader-markings): the stroke merge, the
 * book-page map and the doc-size cap. Run:
 *   node --experimental-strip-types src/director/member/markings.selfcheck.ts
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  shapePts, cutLine, cutsPart, sameLine, snapDrawn, markBox, boxOf, inPoly, lassoed, keptTurn, pairOf, reaches, upright, moved, pasted, STAMP_CATS, STAMP_EM, stampOf, stampBox, stampName, stampsIn, HILITE, INK, MAX_DOC_BYTES, PALETTE, ALPHA, MIN_ALPHA, WIDTH_RANGE, clampWidth, isColor, keptAlpha, alphaOf, paintOf, swatchOf, MAX_DOC_STROKES, MAX_STROKE_POINTS, MAX_TEXT, PAPER, TOMBSTONE_KEEP_MS, WIDTH, applyPatch, bookSpans, pieceAt, pieceStarts, decodePts, docBytes, drawStroke, encodePts,
  erasedStrokes, hitsStroke, isStroke, liveStrokes, madeOnOlderCopy, makeStamp, makeStroke, makeText, markKey, overlayPlace, newStrokeId, pageDocId, pageRef, pagesPath, pageWrite,
  partWords, placeStroke, regionAt, spreadPages, staffOwnerId, turnLands, strokeBytes, thin, wholePart, pointerRole, handTurns, penRate, aheadOf, AHEAD_PX, PALM_MS, TAP_MS, type Stroke, type StrokePatch,
  PEN_ALPHA, BAR_EDGE, BAR_GAP, BAR_LIFT, BAR_START, BAR_PULL, BAR_THROW, BAR_VERSION, barArea, barAt, barEdge, barHeld, barKeep, barKept, barLand, barLoose, barPlace, barPlaceOf, barRoom,
  smooth, SMOOTH_MOST, IMAGE_ID, MAX_PICTURE_BYTES, MIN_PICTURE, PICTURE_EDGE, makePicture, markImagePath, onPaper, rubsOut,
} from './markings.ts';
import { newShape } from './shapes.ts';
import { STAMPS } from './stamps.ts';
import { glide, stopGlide, TRAIL_MS, trail } from './glide.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── Points ──
{
  const xy = [0, 0, 72.04, 144.06, 611.95, 791.99, 26214.3, 1];
  const back = decodePts(encodePts(xy));
  check(back.length === xy.length && back.every((v, i) => Math.abs(v - xy[i]) <= 0.05 + 1e-9), 'points come back within a twentieth of a point');
  check(encodePts([1.23, 4.56]).length === 6 && /^[A-Za-z0-9_-]+$/.test(encodePts(xy)), 'six characters a point, safe in a document');
  check(same(decodePts(encodePts([-5, 1e9])), [0, 26214.3]), 'a point off the page is held to its edge, never wrapped');
  // A straight line of 200 samples is its two ends; a corner keeps its corner.
  const line = Array.from({ length: 200 }, (_, i) => [i, i * 2]).flat();
  check(same(thin(line, 0.1), [0, 0, 199, 398]), 'a straight stroke thins to its ends');
  check(same(thin([0, 0, 5, 0.01, 10, 0, 10, 5, 10, 10], 0.1), [0, 0, 10, 0, 10, 10]), 'a corner survives thinning');
  check(same(thin([3, 4], 1), [3, 4]) && same(thin([], 1), []), 'a dot stays a dot');
  // A long scribble is thinned harder until it fits.
  const scribble = Array.from({ length: 30000 }, (_, i) => [300 + 200 * Math.sin(i / 7), 400 + 300 * Math.cos(i / 11) + (i % 2)]).flat();
  const s = makeStroke('pen', 'k', scribble, 1);
  check(isStroke(s) && s.pts.length / 6 <= MAX_STROKE_POINTS, 'one stroke never stores more than its cap of points');
  check(makeStroke('hi', 'r', [1, 1, 9, 9], 5).w > makeStroke('pen', 'r', [1, 1, 9, 9], 5).w, 'the highlighter is wider than the pen');
}

// ── Lines cleaned as they are kept (#reader-smooth) ──
{
  // What an iPad gives for a slow curve: half a CSS pixel at a time, about 0.37pt on a whole page.
  const STEP = 0.37, grid = (v: number) => Math.round(v / STEP) * STEP;
  const hand = (n: number, at: (u: number) => [number, number]) => Array.from({ length: n }, (_, i) => at(i / (n - 1)).map(grid)).flat();
  const slur = hand(120, u => [100 + 90 * u, 200 - 14 * Math.sin(Math.PI * u)]);
  const three = hand(40, u => (u < 0.5 ? [100 + 3 * Math.sin(u * 2 * Math.PI), 100 + 6 * u * 2] : [100 + 3.4 * Math.sin((u * 2 - 1) * Math.PI), 106 + 6 * (u * 2 - 1)]));
  const el = [...hand(30, u => [50, 50 + 20 * u]), ...hand(30, u => [50 + 14 * u, 70])];
  // The largest distance from any point of `a` to the line through `b`.
  const farthest = (a: readonly number[], b: readonly number[]) => {
    let m = 0;
    for (let i = 0; i < a.length; i += 2) {
      let d = Infinity;
      for (let j = 0; j + 3 < b.length; j += 2) {
        const x = b[j + 2] - b[j], y = b[j + 3] - b[j + 1], t = Math.max(0, Math.min(1, ((a[i] - b[j]) * x + (a[i + 1] - b[j + 1]) * y) / (x * x + y * y || 1)));
        d = Math.min(d, Math.hypot(a[i] - b[j] - x * t, a[i + 1] - b[j + 1] - y * t));
      }
      m = Math.max(m, d);
    }
    return m;
  };
  // How much a line's direction jumps about, in radians a step, taken every 2pt along it.
  const wobble = (xy: readonly number[]) => {
    const p: number[] = [xy[0], xy[1]];
    for (let i = 2; i < xy.length; i += 2) if (Math.hypot(xy[i] - p[p.length - 2], xy[i + 1] - p[p.length - 1]) >= 2) p.push(xy[i], xy[i + 1]);
    let sum = 0, n = 0, was = NaN;
    for (let i = 2; i < p.length; i += 2) { const a = Math.atan2(p[i + 1] - p[i - 1], p[i] - p[i - 2]); if (!Number.isNaN(was)) { sum += (a - was) ** 2; n++; } was = a; }
    return Math.sqrt(sum / n);
  };
  const kept = (xy: number[], tool: 'pen' | 'hi' = 'pen') => decodePts(makeStroke(tool, 'k', xy, 1, undefined, undefined, true).pts);
  const ends = (xy: readonly number[]) => [...xy.slice(0, 2), ...xy.slice(-2)];
  for (const [name, xy] of [['slur', slur], ['3', three], ['L', el]] as const) for (const tool of ['pen', 'hi'] as const) {
    const most = SMOOTH_MOST * (tool === 'hi' ? 2 : 1), s = smooth(xy, tool), k = kept(xy, tool);
    check(farthest(s, xy) <= most + 1e-9 && farthest(xy, s) <= most + 0.2, `${name}, ${tool}: no point of a cleaned line is more than ${most}pt from where the pen was`);
    check(same(ends(s), ends(xy)) && ends(k).every((v, i) => Math.abs(v - ends(xy)[i]) <= 0.05 + 1e-9), `${name}, ${tool}: the two ends stay where the pen put them`);
    check(farthest(k, s) <= 0.15 && farthest(s, k) <= 0.15, `${name}, ${tool}: the line kept is the line that was on screen as it was drawn`);
  }
  // A level line with a stray sample here and there: only the bound itself keeps those from being pulled all the way back.
  const stray = Array.from({ length: 150 }, (_, i) => [100 + i * 0.7, 300 + (i % 15 === 7 ? 0.5 : 0)]).flat();
  const went = (tool: 'pen' | 'hi', by: number) => { const xy = stray.map((v, i) => (i % 2 && v > 300 ? 300 + by : v)), s = smooth(xy, tool); return s.length === xy.length ? Math.max(...xy.map((_, i) => (i % 2 ? 0 : Math.hypot(s[i] - xy[i], s[i + 1] - xy[i + 1])))) : NaN; };
  check(Math.abs(went('pen', 0.5) - SMOOTH_MOST) < 1e-6 && Math.abs(went('hi', 1) - 2 * SMOOTH_MOST) < 1e-6, 'a stray sample is moved as far as the bound and no farther');
  check(SMOOTH_MOST <= 0.45, 'the correction stays very slight');
  check(wobble(slur) > 0.08 && wobble(smooth(slur)) < wobble(slur) / 3 && wobble(kept(slur)) < wobble(slur) / 2, 'a slow curve loses its stairs, on screen and as kept');
  const corner = [50, 70].map(grid);
  check(farthest(corner, smooth(el)) < 0.02 && farthest(corner, kept(el)) < 0.2, 'a sharp corner stays where it is');
  // A corner at any angle, pointing any way: half-pixel steps can make the sample beside the tip turn more than the tip,
  // and a tip taken for a curve is pulled in. How far a line reaches out at its corner, away from both legs:
  for (const deg of [90, 118, 145, 165, 180]) for (const tool of ['pen', 'hi'] as const) {
    let lost = 0;
    for (let k = 0; k < 90; k++) {
      const a = k * Math.PI / 45 + 0.013, b = a + deg * Math.PI / 180, bx = Math.cos(a) - Math.cos(b), by = Math.sin(a) - Math.sin(b);
      const xy = Array.from({ length: 61 }, (_, i) => { const q = (i - 30) * 0.3, w = q < 0 ? a : b; return [grid(100 + Math.cos(w) * q), grid(100 + Math.sin(w) * q)]; }).flat();
      const out = (l: readonly number[]) => Math.max(...l.map((v, i) => (i % 2 ? -Infinity : ((v - 100) * bx + (l[i + 1] - 100) * by) / Math.hypot(bx, by))));
      lost = Math.max(lost, out(xy) - out(smooth(xy, tool)));
    }
    check(lost < 0.1, `${tool}: a corner that turns ${deg} degrees keeps its tip, whichever way it points (${lost.toFixed(2)}pt lost)`);
  }
  const tall = (xy: readonly number[]) => { const y = xy.filter((_, i) => i % 2), x = xy.filter((_, i) => !(i % 2)); return [Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)]; };
  check(tall(kept(three)).every((v, i) => Math.abs(v - tall(three)[i]) < 0.45), 'a small 3 keeps its size');
  // A line that grows changes only near the pen, and by no more than the bound.
  const part = smooth(slur.slice(0, 160)), whole = smooth(slur);
  check(farthest(part, whole) <= SMOOTH_MOST, 'a growing line does not jump about behind the pen');
  check(same(kept([10, 10]), [10, 10]) && same(kept([10, 10, 10, 10]), [10, 10, 10, 10]) && same(smooth([]), []), 'a dot stays a dot');
  check(same(kept([10, 10, 20, 12]), [10, 10, 20, 12]), 'a quick dash of two points is kept as it is');
  const long = makeStroke('pen', 'k', Array.from({ length: 30000 }, (_, i) => [300 + 200 * Math.sin(i / 7), 400 + 300 * Math.cos(i / 11)]).flat(), 1, undefined, undefined, true);
  check(isStroke(long) && long.pts.length / 6 <= MAX_STROKE_POINTS, 'a long scribble still keeps to the cap of points');
  const shade = Array.from({ length: 7000 }, (_, i) => [100 + i * 0.02 + 5 * Math.sin(i / 12), 200 + 14 * Math.cos(i / 12)].map(grid)).flat();
  check(kept(shade).length / 2 <= MAX_STROKE_POINTS && farthest(smooth(shade), kept(shade)) <= 0.3, 'shading past the cap is kept as it was drawn on screen, wobble taken out');
  // Only a hand's pen or highlighter line: a straightened line, white-out and an old caller store what they always did.
  check(same(decodePts(makeStroke('pen', 'k', slur, 1).pts), decodePts(encodePts(thin(slur, 0.12)))), 'a line not drawn by hand is not smoothed');
  check(makeStroke('wo', 'k', slur, 1, undefined, undefined, true).pts === makeStroke('wo', 'k', slur, 1).pts, 'white-out is not smoothed');
  check(same(Object.keys(makeStroke('pen', 'k', slur, 1, undefined, undefined, true)).sort(), Object.keys(makeStroke('pen', 'k', slur, 1)).sort()), 'nothing new is stored');
}

// ── What counts as a stroke ──
const pen = (t: number, xy = [10, 10, 20, 20]): Stroke => makeStroke('pen', 'k', xy, t);
{
  check(isStroke(pen(1)) && isStroke({ ...pen(1), x: 5 }), 'a stroke, and an erased one, are strokes');
  for (const bad of [null, 7, 'x', {}, { ...pen(1), tool: 'brush' }, { ...pen(1), color: '#000' }, { ...pen(1), w: 0 }, { ...pen(1), w: 999 },
    { ...pen(1), pts: '' }, { ...pen(1), pts: 'AAAAA' }, { ...pen(1), pts: 'AA AAA' }, { ...pen(1), t: '1' }, { ...pen(1), x: 'yes' }, { x: 3 }]) {
    check(!isStroke(bad), `not a stroke: ${JSON.stringify(bad)}`);
  }
  check(/^[a-z0-9]{10,}$/.test(newStrokeId()) && newStrokeId() !== newStrokeId(), 'a stroke id is letters and digits (a field name), and new each time');
  check(hitsStroke(pen(1, [10, 10, 50, 10]), 30, 12, 3) && !hitsStroke(pen(1, [10, 10, 50, 10]), 30, 20, 3) && hitsStroke(pen(1, [10, 10]), 11, 11, 3),
    'the eraser takes a stroke it touches, a dot too, and leaves one it misses');
}

// ── Stroke merge: what Firestore's merge leaves, in any order ──
{
  const a: StrokePatch = { s1: pen(1) }, b: StrokePatch = { s2: pen(2) };
  const ab = applyPatch(applyPatch(undefined, a), b), ba = applyPatch(applyPatch(undefined, b), a);
  check(same(Object.keys(ab).sort(), ['s1', 's2']) && same(ab.s1, ba.s1) && same(ab.s2, ba.s2), 'two devices add a stroke each: both stay, in either order');
  // Device A erases s1 while device B, offline, adds s3.
  const erased = applyPatch(ab, { s1: { x: 99 } });
  const both = applyPatch(erased, { s3: pen(3) });
  check(same(liveStrokes(both).map(([id]) => id), ['s2', 's3']), 'an erase on one device and a new stroke on another both land');
  check(isStroke(both.s1) && (both.s1 as Stroke).x === 99 && (both.s1 as Stroke).pts === pen(1).pts, 'erasing leaves the stroke in the doc with a tombstone');
  check(same(liveStrokes(applyPatch(both, { s1: { x: null } })).map(([id]) => id), ['s1', 's2', 's3']), 'undo clears the tombstone and the stroke is back, in its old place');
  check(!('s1' in applyPatch(both, { s1: null })) && 's2' in applyPatch(both, { s1: null }), 'dropping an entry removes only that entry');
  // A bring-back that lands after the entry was dropped leaves an empty entry, which is skipped.
  const odd = applyPatch(applyPatch(both, { s1: null }), { s1: { x: null } });
  check(same(odd.s1, {}) && same(liveStrokes(odd).map(([id]) => id), ['s2', 's3']), 'a leftover empty entry draws nothing and breaks nothing');
  check(same(liveStrokes({ z: pen(5), a: pen(5), m: pen(1) }, { q: pen(3) }, undefined).map(([id]) => id), ['m', 'q', 'a', 'z']),
    'a page draws both its docs, oldest stroke first');
  const DEL = Symbol('delete');
  const sent = pageWrite({ s1: pen(1), s2: { x: 4 }, s3: { x: null }, s4: null }, DEL).strokes as Record<string, unknown>;
  check(same(sent.s1, pen(1)) && same(sent.s2, { x: 4 }) && (sent.s3 as { x: unknown }).x === DEL && sent.s4 === DEL, 'a write names only the fields it changes');
  check(same(pageWrite({}, DEL, 'aa'), { sha256: 'aa' }) && !('strokes' in pageWrite({}, DEL)) && !('sha256' in pageWrite({ s1: { x: 1 } }, DEL)),
    'a write never carries an empty strokes map (a merge would wipe the page), and sha256 only when asked');
}

// ── Doc-size cap ──
{
  const big = (n: number, at = 1) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`s${i}`, { ...pen(at + i), pts: 'AAAAAA'.repeat(10) }]));
  const one = pen(1);
  const bytes = strokeBytes('id', one);
  check(MAX_DOC_BYTES < 1_048_576 * 0.6 && MAX_DOC_STROKES < 1500, 'a page doc is capped well under 1 MiB and under the rules\' stroke count');
  // Firestore's index budget for one document, if `strokes` were NOT exempted: 14 entries a stroke
  // (tombstone included), each about 300 bytes of names plus its value, the values twice over.
  check(MAX_DOC_STROKES * 14 < 40_000 && MAX_DOC_STROKES * 14 * 300 + 4 * MAX_DOC_BYTES < 8 * 1_048_576,
    'a full page doc stays inside Firestore\'s index limits (40,000 entries, 8 MiB) even with no indexing exemption');
  check(TOMBSTONE_KEEP_MS === 30 * 86_400_000, 'an erased stroke is kept 30 days');
  check(JSON.stringify(pageWrite({ a: { x: 1 } }, null, 'ab', { path: 'members/parts/p/Flute 1.pdf', part: 'Flute 1' })) === JSON.stringify({ sha256: 'ab', path: 'members/parts/p/Flute 1.pdf', part: 'Flute 1', strokes: { a: { x: 1 } } })
    && !('path' in pageWrite({ a: { x: 1 } }, null, undefined, { path: 'p' })),
    'a write that keeps the marks on the open copy also says which piece and part they are on');
  check(same(placeStroke([undefined, undefined], bytes, 0), { spill: '', drop: [] }), 'a new page takes the stroke in its first doc');
  const fullCount = big(MAX_DOC_STROKES);
  check(same(placeStroke([fullCount, {}], bytes, 0), { spill: 'b', drop: [] }), 'a doc at its stroke count spills to the second doc');
  const fat = { s: { ...one, pts: 'AAAAAA'.repeat(MAX_DOC_BYTES / 6) } };
  check(docBytes(fat) > MAX_DOC_BYTES && same(placeStroke([fat, undefined], bytes, 0), { spill: 'b', drop: [] }), 'a doc at its byte cap spills too');
  check(placeStroke([fullCount, fullCount], bytes, 0) === null, 'both docs full: the page is full');
  // A full doc lets go of old tombstones first, never fresh ones.
  const NOW = 10 * TOMBSTONE_KEEP_MS;
  const withOld = { ...fullCount, s0: { ...(fullCount.s0 as Stroke), x: 1 }, s1: { ...(fullCount.s1 as Stroke), x: NOW - 1000 } };
  check(same(placeStroke([withOld, {}], bytes, NOW), { spill: '', drop: ['s0'] }), 'a full doc drops strokes erased over a week ago and takes the new one');
  const withFresh = { ...fullCount, s0: { ...(fullCount.s0 as Stroke), x: NOW - 1000 } };
  check(same(placeStroke([withFresh, {}], bytes, NOW), { spill: 'b', drop: [] }), 'a stroke erased this week is never dropped for room');
  check(docBytes({ junk: { a: 'x'.repeat(5000) } }) > 5000, 'an entry the reader cannot draw still counts toward the cap');
}

// ── Book-page map ──
{
  // Flute 1 (3 pages), a TACET page, Flute 1 of the next piece (2 pages).
  const spans = bookSpans([{ path: 'members/parts/a/Flute 1.pdf', sha256: 'aa', pages: 3 }, { pages: 1 }, { path: 'members/parts/b/Flute 1.pdf', sha256: 'bb', pages: 2 }]);
  check(same(pageRef(spans, 1), { path: 'members/parts/a/Flute 1.pdf', sha256: 'aa', page: 1 })
    && same(pageRef(spans, 3), { path: 'members/parts/a/Flute 1.pdf', sha256: 'aa', page: 3 }), 'a book page is its part\'s own page');
  check(pageRef(spans, 4) === null, 'a TACET page takes no marks');
  check(same(pageRef(spans, 5), { path: 'members/parts/b/Flute 1.pdf', sha256: 'bb', page: 1 })
    && same(pageRef(spans, 6), { path: 'members/parts/b/Flute 1.pdf', sha256: 'bb', page: 2 }), 'the part after a TACET page starts at its own page 1');
  check(pageRef(spans, 7) === null && pageRef(spans, 0) === null, 'no page outside the book');
  const single = wholePart('members/parts/a/Flute 1.pdf', 'aa');
  check(same(pageRef(single, 3), pageRef(spans, 3)), 'the single part and the book name the same page, so the marks are the same marks');
  check(same(pageRef(single, 400), { path: 'members/parts/a/Flute 1.pdf', sha256: 'aa', page: 400 }), 'a single part maps every page');
  // Score view (#reader-score-view): which pages show, where a turn lands, which page a point is on.
  check(same(spreadPages(3, 6, true), [3, 4]) && same(spreadPages(6, 6, true), [6]) && same(spreadPages(3, 6, false), [3]) && same(spreadPages(1, 1, true), [1]),
    'two pages show the page and the next; a last odd page shows alone, and one page is one page');
  check(same(spreadPages(3, 6, true).map(n => pageRef(spans, n)), [pageRef(spans, 3), null]), 'each page of a spread is its own part\'s page; a TACET page beside one takes no marks');
  check(turnLands(1, 6, 1, true) === 3 && turnLands(3, 6, 1, true) === 5 && turnLands(5, 6, 1, true) === 5 && turnLands(4, 5, 1, true) === 4 && turnLands(3, 5, 1, true) === 5,
    'a forward turn moves two pages, and from the last spread it stays');
  check(turnLands(5, 6, -1, true) === 3 && turnLands(2, 6, -1, true) === 1 && turnLands(1, 6, -1, true) === 1, 'a back turn moves two pages, never before page 1');
  check(turnLands(1, 6, 1, false) === 2 && turnLands(6, 6, 1, false) === 6 && turnLands(1, 6, -1, false) === 1 && turnLands(4, 6, -1, false) === 3, 'one page turns one page, clamped at both ends');
  // Pieces (#piece-spreads): a spread never crosses a piece start; a turn from a piece's lone last page opens the next piece's first two.
  check(same(spreadPages(3, 8, true, [1, 4]), [3]) && same(spreadPages(1, 8, true, [1, 4]), [1, 2]) && same(spreadPages(4, 8, true, [1, 4]), [4, 5]),
    'a spread stops at the last page of a piece');
  check(turnLands(1, 8, 1, true, [1, 4]) === 3 && turnLands(3, 8, 1, true, [1, 4]) === 4 && turnLands(4, 8, 1, true, [1, 4]) === 6 && turnLands(6, 8, 1, true, [1, 4]) === 8,
    'forward: through the piece, its lone last page, then the next piece\'s first two');
  check(turnLands(4, 8, -1, true, [1, 4]) === 3 && turnLands(3, 8, -1, true, [1, 4]) === 1 && turnLands(6, 8, -1, true, [1, 4]) === 4,
    'back: lands on the earlier piece\'s own spread start');
  // One page at a time (#reader-single): pieces 1 to 3, 4, and 5 to 8.
  const go = (n: number, by: 1 | -1) => turnLands(n, 8, by, true, [1, 4, 5], true), walk = (n: number, by: 1 | -1) => { const out = [n]; for (let i = 0; i < 9; i++) { const to = go(out.at(-1)!, by); if (to === out.at(-1)) break; out.push(to); } return out; };
  check(same(walk(1, 1), [1, 2, 4, 5, 6, 7]) && same(walk(7, -1), [7, 6, 5, 4, 2, 1]), 'one page at a time: every pair, no page shown alone that need not be, and back by the same steps');
  check(turnLands(3, 8, 1, false, [1, 4], true) === 4 && turnLands(4, 8, -1, false, [1, 4], true) === 3, 'with one page showing it changes nothing');
  const sides = [{ id: 'L', x0: 0, x1: 0.5, y0: 0, y1: 1 }, { id: 'R', x0: 0.5, x1: 1, y0: 0, y1: 1 }];
  check(regionAt(sides, 0.2, 0.5)?.id === 'L' && regionAt(sides, 0.8, 0.9)?.id === 'R' && regionAt(sides, 0.5, 0.5)?.id === 'L' && regionAt(sides, 1, 0.5)?.id === 'R',
    'a point is on the left page or the right one');
  check(!regionAt(sides, -0.01, 0.5) && !regionAt(sides, 1.01, 0.5) && !regionAt(sides, 0.3, 1) && !regionAt(sides, 0.3, -0.1), 'off the canvas is on no page');
  const halves = [{ id: 'next', y0: 0, y1: 0.5 }, { id: 'this', y0: 0.5, y1: 1 }];
  check(regionAt(halves, 0.9, 0.2)?.id === 'next' && regionAt(halves, 0, 0.7)?.id === 'this' && regionAt([{ id: 'one', y0: 0, y1: 1 }], 1, 0)?.id === 'one',
    'a half turn and a single page are shares with no columns: the whole width');
  // The part's name in words (#marks-part-name) rides with the span, and changes nothing about which page is which.
  const name = partWords('Overture to Die Fledermaus', 'Flute 1');
  check(name === 'Overture to Die Fledermaus: Flute 1', 'a part is named by its piece, then the part');
  const named = bookSpans([{ path: 'members/parts/a/Flute 1.pdf', sha256: 'aa', pages: 3, part: name }, { pages: 1 }, { path: 'members/parts/b/Flute 1.pdf', sha256: 'bb', pages: 2 }]);
  check(named[0].part === name && !('part' in named[1]) && wholePart('p', 'aa', name)[0].part === name && !('part' in wholePart('p', 'aa')[0]),
    'a span carries its part\'s name when it is known, and no empty one when it is not');
  check(same(pageRef(named, 3), pageRef(spans, 3)) && same(pageRef(named, 5), pageRef(spans, 5)), 'the name moves no page');
  // Pieces (#book-pieces): one bookmark a piece at its first page, from the book's own entries, a TACET piece included.
  const book = [
    { path: 'a', sha256: 'aa', pages: 3, piece: 'Overture' }, { path: 'a2', sha256: 'a2', pages: 1, piece: 'Overture' },
    { pages: 1, piece: 'Interlude' }, { path: 'b', sha256: 'bb', pages: 2, piece: 'Symphony No. 5: Finale' }, { pages: 2 },
  ];
  check(same(pieceStarts(book), [{ title: 'Overture', at: 1 }, { title: 'Interlude', at: 5 }, { title: 'Symphony No. 5: Finale', at: 6 }]),
    'every piece of a book starts a bookmark at its first page, a TACET piece at its TACET page, and the parts of one piece (a flute and its piccolo) are one piece');
  check(pieceStarts(book).every(p => pageRef(bookSpans(book), p.at)?.page === 1 || pageRef(bookSpans(book), p.at) === null) && pieceStarts([{ pages: 4 }]).length === 0 && pieceStarts([]).length === 0,
    'a piece begins on its part\'s own page 1 (or its TACET page), an entry with no title starts nothing, and an empty book has no pieces');
  check(same(pieceStarts(book.map(e => ({ ...e, pages: e.pages === 3 ? 5 : e.pages }))).map(p => p.at), [1, 7, 8]),
    'a part that grows moves the pieces after it, because they are read from the book as it is, never stored');
  check(same(pieceStarts([{ pages: 2, piece: 'Overture', composer: 'A' }, { pages: 1, piece: 'Waltz' }, { pages: 1, piece: 'Overture', composer: 'B' }]), [{ title: 'Overture', at: 1, composer: 'A' }, { title: 'Waltz', at: 3 }, { title: 'Overture', at: 4, composer: 'B' }]),
    'a piece carries its own composer, also when another piece of the book has the same title');
  const starts = pieceStarts(book);
  check(pieceAt(starts, 1) === 0 && pieceAt(starts, 4) === 0 && pieceAt(starts, 5) === 1 && pieceAt(starts, 6) === 2 && pieceAt(starts, 8) === 2 && pieceAt([], 3) === -1 && pieceAt([{ title: 'x', at: 3 }], 2) === -1,
    'the piece a page is in is the last one that has begun by it, a piece\'s own first page included, and none before the first');
  check(same(pageWrite({ a: { x: 1 } }, null, 'ab', { path: 'p', part: name }), { sha256: 'ab', path: 'p', part: name, strokes: { a: { x: 1 } } })
    && same(pageWrite({ a: { x: 1 } }, null, 'ab', { path: 'p', part: undefined }), { sha256: 'ab', path: 'p', strokes: { a: { x: 1 } } })
    && (pageWrite({}, null, 'ab', { path: 'p', part: 'x'.repeat(300) }).part as string).length === 200,
    'the name is written beside the file\'s path when the copy is, left out when unknown, and cut to what the Hub accepts');
}

// ── Replaced part, and where marks live ──
check(madeOnOlderCopy('aa', 'bb') && !madeOnOlderCopy('aa', 'aa') && !madeOnOlderCopy('', 'bb') && !madeOnOlderCopy('aa', '') && !madeOnOlderCopy(undefined, 'bb'),
  '"made on an older copy" only when both hashes are known and differ');
{
  const path = 'members/parts/pc/Flute 1.pdf';
  const key = await markKey(path);
  check(key === createHash('sha256').update(path).digest('hex').slice(0, 40) && /^[0-9a-f]{40}$/.test(key), 'the part key is 40 hex of the sha256 of its path');
  check(key !== await markKey('members/parts/pc/Oboe.pdf'), 'another part, another key');
  check(pagesPath('p1', key) === `markings/p1/parts/${key}/pages` && pageDocId(12) === '12' && pageDocId(12, 'b') === '12b', 'markings/{owner}/parts/{key}/pages/{page}, and the spill doc');
  check(staffOwnerId('u1') === 'staff:u1', 'staff marks live under their own account');
}

// ── Drawing: one path a stroke, a dot for a tap ──
{
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => (k in o ? o[k] : (...a: unknown[]) => { calls.push(`${k}(${a.length})`); }),
    set: (o, k: string, v) => { o[k] = v; return true; },
  }) as unknown as Parameters<typeof drawStroke>[0];
  drawStroke(ctx, { tool: 'pen', color: 'r', w: 2 }, [0, 0, 5, 5, 10, 0, 15, 5]);
  check(calls.join() === 'beginPath(0),moveTo(2),quadraticCurveTo(4),quadraticCurveTo(4),lineTo(2),stroke(0)' && ctx.globalAlpha === 1 && ctx.lineWidth === 2, 'a pen stroke is one smooth path at full strength');
  // A line that turns back on itself: each turn is a corner (two lines), never a hairpin curve.
  // Safari's canvas leaves a hole in a wide stroke there, which showed as gaps in a highlighter line.
  calls.length = 0;
  drawStroke(ctx, { tool: 'hi', color: 'k', w: 11 }, [0, 0, 10, 0, 4, 1, 14, 1, 20, 6]);
  check(calls.join() === 'beginPath(0),moveTo(2),lineTo(2),lineTo(2),lineTo(2),lineTo(2),quadraticCurveTo(4),lineTo(2),stroke(0)', 'where a stroke turns back it draws a corner, not a hairpin curve; a gentle bend stays a curve');
  calls.length = 0;
  drawStroke(ctx, { tool: 'hi', color: 'k', w: 11 }, [3, 3]);
  check(calls.join() === 'beginPath(0),arc(5),fill(0)' && ctx.globalAlpha < 1, 'a tap is a dot, and the highlighter is see-through');
  calls.length = 0;
  drawStroke(ctx, { tool: 'pen', color: 'k', w: 2 }, [3, 3, 3, 3, 3, 3]);
  check(calls.join() === 'beginPath(0),arc(5),fill(0)', 'a tap heard at one spot more than once is a dot too: Safari draws no line of no length');
}

// ── Stamps (#reader-stamps, #reader-stamp-tray): each one entry in the page's strokes, merged as a stroke is ──
{
  const ids = STAMPS.map(d => d.id);
  check(['pp', 'p', 'mp', 'mf', 'f', 'ff', 'acc', 'stac', 'ten', 'down', 'up', 'br', '0', '1', '2', '3', '4'].every(g => !!stampOf(g)),
    'every stamp ever stored is still a stamp (ids are stored: never renamed or removed)');
  check(new Set(ids).size === ids.length && STAMPS.length >= 150 && STAMPS.every(d => d.name && STAMP_CATS.some(c => c.id === d.cat)),
    'over 150 stamps, each with its own id, a name, and a page of the tray');
  check(['fret6', 'fret4', 'fdot', 'fmute', 'fopen', 'g1', 'g6', 'strumd', 'strumu', 'tab', 'pm', 'capo'].every(id => stampOf(id)?.cat === 'gtr' && !!(stampOf(id)?.d || stampOf(id)?.t))
    && STAMP_CATS.some(c => c.id === 'gtr' && c.word === 'Guitar')
    && ((box: Stroke, b: { w: number; h: number }) => !hitsStroke(box, 100, 100, 0) && !hitsStroke(box, 100 + b.w / 5, 100 - b.h / 5, 1)
      && !hitsStroke(box, 100 - b.w / 2 + 1, 100, 0) && !hitsStroke(box, 100 - b.w / 2 - 1, 100, 10) && hitsStroke(box, 100 - b.w / 2 - 8, 100, 10) && hitsStroke(box, 100, 100 + b.h / 2, 1) && hitsStroke(box, 100, 100 - b.h / 2, 0) && hitsStroke(box, 100 - b.w / 2 - 10, 100, 12) && hitsStroke(makeStamp('fdot', 'k', 100, 100, 1)!, 100, 100, 0))(makeStamp('fret6', 'k', 100, 100, 1, 40)!, stampBox('fret6', 40)!)
    && !hitsStroke(makeStamp('fret6', 'k', 100, 100, 1, 18)!, 103, 103, 14),
    'guitar signs (#reader-guitar): chord boxes, a finger dot, string numbers, strums, a tab clef and the usual words, in their own Guitar group; a chord box is found on its frame only, so dots go inside it');
  check(STAMP_CATS.every(c => stampsIn(c.id).length >= 5) && STAMP_CATS.length === new Set(STAMP_CATS.map(c => c.id)).size,
    'every page of the tray has stamps on it');
  check(STAMPS.every(d => (d.t !== undefined) !== (d.d !== undefined) && (d.t !== undefined ? d.t.length > 0 && d.t.length <= 12 : (d.w ?? 0) > 0 && (d.h ?? 0) > 0 && /^(?:[MLQCZ](?:-?\d+(?:,-?\d+)?(?: -?\d+,-?\d+)*)?)+$/.test(d.d ?? ''))),
    'a stamp is words or a path (moveTo, lineTo, the two curves, close), never both');
  check(STAMPS.filter(d => d.d).every(d => [...(d.d ?? '').matchAll(/-?\d+/g)].every(([n]) => Math.abs(Number(n)) <= 1200)),
    'a path stays inside its em, centred');
  check(['dyn', 'art', 'str', 'fing', 'br', 'acc', 'clef', 'orn', 'tempo', 'nav', 'cue'].every(c => stampsIn(c).length) && ['ferm', 'down', 'up', 'harm', 'pizz', 'arco', 'gclef', 'segno', 'coda', 'glasses', 'rit', 'atempo', 'tr', 'sharp', 'flat', 'nat', 'caes', 'sfz', 'fp'].every(g => !!stampOf(g)),
    'the stamps an orchestral player reaches for: dynamics, bowings, string words, clefs, navigation, glasses, tempo, ornaments, accidentals');
  check(stampName('mf') === 'Mezzo forte' && stampName('nope') === 'Stamp' && !stampOf(undefined) && !stampOf(3), 'a stamp\'s name, and an unknown one is just a stamp');
  const mf = makeStamp('mf', 'k', 100, 200, 1);
  check(isStroke(mf) && mf.tool === 'st' && mf.g === 'mf' && mf.w === WIDTH.st && same(decodePts(mf.pts), [100, 200]) && strokeBytes('s1', mf) < 120,
    'a stamp is one small entry: which one, one fixed size, its centre in PDF points');
  for (const bad of [{ ...mf, g: 'sfzzz' }, { ...mf, g: undefined }, { ...mf, g: 'constructor' }, { ...mf, pts: encodePts([1, 1, 2, 2]) }]) {
    check(!isStroke(bad), `not a stamp (skipped, never drawn wrong): ${JSON.stringify(bad)}`);
  }
  const mfBox = stampBox('mf', WIDTH.st);
  check(!!mfBox && hitsStroke(mf, 105, 203, 0) && hitsStroke(mf, 100 + mfBox.w / 2 + 2, 200, 3) && !hitsStroke(mf, 100 + mfBox.w / 2 + 2, 200, 0) && !hitsStroke(mf, 100, 200 + mfBox.h / 2 + 2, 0),
    'a touch on a stamp finds it (to move or erase it), and one beside it does not');
  const dot = makeStamp('stac', 'k', 100, 200, 1);
  check(hitsStroke(dot, 104, 203, 0) && !hitsStroke(dot, 105, 200, 0) && hitsStroke(mf, 105, 200, 0), 'a dot takes less room than a dynamic, but is still found under a fingertip');
  // Size: a stamp's box grows with its size, so a large one is found where it is drawn, and a small one takes little room.
  const big = makeStamp('mf', 'k', 100, 200, 1, 36), bigBox = stampBox('mf', 36);
  check(!!bigBox && !!mfBox && Math.abs(bigBox.w - 2 * mfBox.w) < 1e-9 && hitsStroke(big, 100 + bigBox.w / 2 - 1, 200, 0) && !hitsStroke(mf, 100 + bigBox.w / 2 - 1, 200, 0),
    'a stamp twice the size is found twice as far out');
  check(!!stampBox('glasses', 18) && (stampBox('rit', 18)?.w ?? 0) > (stampBox('p', 18)?.w ?? 1) && stampBox('nope', 18) === null, 'words take their own room; an unknown stamp has none');
  // A stamp is sized after it is put down: one field, merged like a move, undone to its old size.
  check(same(pageWrite({ s1: { w: 30 } }, 'DEL'), { strokes: { s1: { w: 30 } } }), 'sizing a stamp writes only strokes.<id>.w');
  const sized = applyPatch(applyPatch(undefined, { s1: mf }), { s1: { w: 30 } });
  check((sized.s1 as Stroke).w === 30 && (sized.s1 as Stroke).g === 'mf' && same(decodePts((sized.s1 as Stroke).pts), [100, 200]) && isStroke(sized.s1),
    'a sized stamp keeps everything but its size');
  check(!isStroke({ ...mf, w: 0 }) && !isStroke({ ...mf, w: 41 }), 'a size out of range is not a stamp');
  // Place, move, erase, on one device.
  const placed = applyPatch(undefined, { s1: mf });
  const moved = applyPatch(placed, { s1: { pts: encodePts([300, 50]) } });
  check(same(liveStrokes(moved).map(([, s]) => [s.g, ...decodePts(s.pts)]), [['mf', 300, 50]]) && (moved.s1 as Stroke).t === 1 && (moved.s1 as Stroke).color === 'k',
    'a moved stamp keeps everything but its place');
  check(liveStrokes(applyPatch(moved, { s1: { x: 9 } })).length === 0 && same(decodePts((applyPatch(moved, { s1: { x: 9 } }).s1 as Stroke).pts), [300, 50]),
    'an erased stamp stays in the doc with a tombstone, where it was');
  check(same(liveStrokes(applyPatch(moved, { s1: { pts: mf.pts } })).map(([, s]) => decodePts(s.pts)), [[100, 200]]), 'undo of a move puts it back');
  // A move is written as one field, never the whole entry: nothing else of the stamp can be lost by it.
  check(same(pageWrite({ s1: { pts: 'AAAAAA' } }, 'DEL'), { strokes: { s1: { pts: 'AAAAAA' } } }), 'a move writes only strokes.<id>.pts');
  // Two devices of one player.
  const a: StrokePatch = { s2: makeStamp('down', 'r', 10, 10, 2) }, b: StrokePatch = { s3: makeStroke('pen', 'k', [5, 5, 9, 9], 3) };
  const ab = applyPatch(applyPatch(placed, a), b), ba = applyPatch(applyPatch(placed, b), a);
  check(same(liveStrokes(ab), liveStrokes(ba)) && same(liveStrokes(ab).map(([id]) => id), ['s1', 's2', 's3']), 'one device stamps while another draws: both stay, in either order');
  const moveA: StrokePatch = { s1: { pts: encodePts([400, 400]) } }, eraseB: StrokePatch = { s1: { x: 50 } };
  const m1 = applyPatch(applyPatch(ab, moveA), eraseB), m2 = applyPatch(applyPatch(ab, eraseB), moveA);
  check(same(m1, m2) && same(liveStrokes(m1).map(([id]) => id), ['s2', 's3']) && same(decodePts((m1.s1 as Stroke).pts), [400, 400]),
    'one device moves a stamp while another erases it: it is erased, in either order, and undo brings it back where it was moved to');
  const moveB: StrokePatch = { s1: { pts: encodePts([20, 30]) } };
  check(same(decodePts((applyPatch(applyPatch(ab, moveA), moveB).s1 as Stroke).pts), [20, 30]) && liveStrokes(applyPatch(applyPatch(ab, moveA), moveB)).length === 3,
    'two devices move the same stamp: the later write is where it is, and nothing else changes');
  // Drawing: a sign is its outline, filled; words are italic letters; an unknown stamp draws nothing.
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => (k in o ? o[k] : (...args: unknown[]) => { calls.push(`${k}(${k === 'fillText' ? args[0] : args.length})`); }),
    set: (o, k: string, v) => { o[k] = v; return true; },
  }) as unknown as Parameters<typeof drawStroke>[0];
  for (const d of STAMPS) {
    calls.length = 0;
    drawStroke(ctx, { tool: 'st', color: 'k', w: WIDTH.st, g: d.id }, [50, 60]);
    if (d.t !== undefined) {
      check(calls.join() === `beginPath(0),fillText(${d.t})` && /^italic [\d.]+px /.test(String(ctx.font)) && ctx.textAlign === 'center', `${d.name}: italic words, centred`);
    } else {
      check(calls[0] === 'beginPath(0)' && calls.at(-1) === 'fill(0)' && !calls.some(c => c.startsWith('fillText') || c.startsWith('stroke(')) && calls.some(c => /^(moveTo|bezierCurveTo|quadraticCurveTo)/.test(c)),
        `${d.name}: its outline, filled once (so a part at partial opacity is even)`);
    }
  }
  // The outline sits on its point, at its size: every moveTo of a sign falls inside its box.
  const pts: number[][] = [];
  const at = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => (k in o ? o[k] : (...args: unknown[]) => { if (/^(moveTo|lineTo|quadraticCurveTo|bezierCurveTo)$/.test(k)) pts.push((args as number[]).slice(-2)); }),
    set: (o, k: string, v) => { o[k] = v; return true; },
  }) as unknown as Parameters<typeof drawStroke>[0];
  drawStroke(at, { tool: 'st', color: 'k', w: 20, g: 'gclef' }, [50, 60]);
  const gBox = stampBox('gclef', 20);
  check(!!gBox && pts.length > 20 && pts.every(([x, y]) => Math.abs(x - 50) <= gBox.w / 2 + 0.5 && Math.abs(y - 60) <= gBox.h / 2 + 0.5) && gBox.h > 20 * STAMP_EM,
    'a sign is drawn inside its box (every point on its outline), centred on its point; a treble clef is taller than its em');
  // The first 17 stamps keep their size (review of #406): the hand drawings' height (and for the signs whose width set
  // their look, width), as a share of the stored size, and the Bravura drawing within 15% of it. The dynamics are
  // Bravura's engraved letters, wider than the device's italic was, and the up-bow narrower: their height is kept.
  const handDrawn: Record<string, [number | null, number | null]> = {
    pp: [null, 0.67], p: [null, 0.67], mp: [null, 0.67], mf: [null, 0.9], f: [null, 0.9], ff: [null, 0.9],
    acc: [0.625, 0.4], stac: [0.2, 0.2], ten: [0.5625, null], down: [0.575, 0.5625], up: [null, 0.625], br: [null, 0.65],
    0: [null, 0.52], 1: [null, 0.52], 2: [null, 0.52], 3: [null, 0.52], 4: [null, 0.52],
  };
  const drift = Object.entries(handDrawn).filter(([g, [w, h]]) => {
    const b = stampBox(g, 1);
    return !b || (w !== null && Math.abs(b.w / w - 1) > 0.15) || (h !== null && Math.abs(b.h / h - 1) > 0.15);
  });
  check(drift.length === 0, `the first 17 stamps draw within 15% of the size they had (off: ${drift.map(([g]) => g).join(', ')})`);
  calls.length = 0;
  drawStroke(ctx, { tool: 'st', color: 'k', w: WIDTH.st, g: 'sfzzz' }, [50, 60]);
  check(calls.length === 0, 'an unknown stamp draws nothing');
  calls.length = 0;
  drawStroke(ctx, { tool: 'st', color: 'k', w: WIDTH.st }, [50, 60]);
  check(calls.length === 0, 'a stamp with no glyph draws nothing');
}

// ── Typed text and white-out (#reader-tools) ──
{
  const t = makeText('  ritard.   poco\ta poco ', 'r', 40, 50, 9);
  check(t?.tool === 'tx' && t.s === 'ritard. poco a poco' && t.pts.length === 6 && isStroke(t), 'typed text is trimmed, kept as one entry with one point');
  {
    const near1 = (p: number, q: number) => Math.abs(p - q) < 0.11;
    // More than one line (#reader-page-text): the point is the first line's, the rest hang under it.
    const two = makeText('\n watch \n\nthe podium \n ', 'k', 100, 100, 1, 10)!, one = { ...two, s: 'the podium' }, b = markBox(two), a = markBox(one);
    check(two.s === 'watch\n\nthe podium' && isStroke(two), 'each line is trimmed, an empty one between them stays, none at the ends');
    check(b.x0 === 100 && b.y0 === a.y0 && near1(b.x1, a.x1) && near1(b.y1, a.y1 + 24), 'its box is as wide as its longest line and as tall as its lines');
    check(hitsStroke(two, 110, 124, 0) && !hitsStroke(one, 110, 124, 0) && !hitsStroke(two, 110, 131, 0), 'the eraser and a tap find it on every line');
    const said: [string, number, number][] = [], pen = new Proxy({} as Record<string, unknown>, { get: (o, k: string) => (k === 'fillText' ? (...v: [string, number, number]) => { said.push(v); } : o[k] ?? (() => {})), set: (o, k: string, v) => { o[k] = v; return true; } }) as unknown as Parameters<typeof drawStroke>[0];
    drawStroke(pen, two, [100, 100]); drawStroke(pen, one, [100, 100]);
    check(same(said, [['watch', 100, 100], ['', 100, 112], ['the podium', 100, 124], ['the podium', 100, 100]]), 'each line is drawn under the last; one line is drawn as it ever was');
    const m = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], r = markBox({ ...two, ...moved(two, 0, 0, 1, m[0], m[1], 90) } as Stroke);
    check(near1((r.x0 + r.x1) / 2, m[0]) && near1((r.y0 + r.y1) / 2, m[1]), 'turned with the rest, it goes round by its middle');
    check(strokeBytes('a', two) - strokeBytes('a', { ...two, s: undefined, tool: 'pen' }) === two.s!.length * 3, 'its letters count for how full the page is');
  }
  check(makeText('   ', 'k', 1, 1, 1) === null, 'no words, no mark');
  check(makeText('x'.repeat(MAX_TEXT + 9), 'k', 1, 1, 1)?.s?.length === MAX_TEXT, 'text has a length');
  check(isStroke({ ...t, s: 'y'.repeat(MAX_TEXT) }) && isStroke({ ...t, s: 'two\nlines' }) && isStroke({ ...t, a: 0.05 }), 'longer words and fainter marks than an older copy makes are kept and sent (#reader-wider-marks)');
  check(!isStroke({ ...t, s: '' }) && !isStroke({ ...t, s: 5 }) && !isStroke({ ...t, s: 'y'.repeat(MAX_TEXT + 1) }) && !isStroke({ ...t, pts: 'AAAAAAAAAAAA' }),
    'text another build or another account wrote is drawn only when it is a short string at one point');
  check(!!t && hitsStroke(t, 41, 50, 0) && hitsStroke(t, 40 + 18 * 12 * 0.5, 52, 0) && !hitsStroke(t, 30, 50, 0) && !hitsStroke(t, 41, 70, 0), 'the eraser takes text anywhere along its line');
  const w = makeStroke('wo', 'k', [10, 10, 60, 10], 3);
  check(w.tool === 'wo' && w.w === WIDTH.wo && isStroke(w) && hitsStroke(w, 30, 13, 0) && !hitsStroke(w, 30, 30, 0), 'white-out is a broad stroke, kept and erased as one');
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => (k in o ? o[k] : (...args: unknown[]) => { calls.push(`${k}(${k === 'fillText' ? args[0] : args.length})`); }),
    set: (o, k: string, v) => { o[k] = v; return true; },
  }) as unknown as Parameters<typeof drawStroke>[0];
  drawStroke(ctx, { tool: 'wo', color: 'r', w: WIDTH.wo }, [10, 10, 60, 10], '#15803d');
  check(ctx.strokeStyle === PAPER && ctx.globalAlpha === 1, 'white-out is paper white whatever colour is picked, and on a shared layer too');
  drawStroke(ctx, { tool: 'wo', color: 'r', w: WIDTH.wo }, [10, 10, 60, 10], '#15803d', 'rgb(244, 235, 217)');
  check(ctx.strokeStyle === 'rgb(244, 235, 217)', 'and the page\'s own colour where the screen gives one (#reader-sepia)');
  calls.length = 0;
  drawStroke(ctx, { tool: 'tx', color: 'r', w: 12, s: 'ritard.' }, [40, 50]);
  check(calls.join() === 'fillText(ritard.)' && ctx.textAlign === 'left' && /^12px Helvetica/.test(String(ctx.font)), 'text is drawn upright from its left end');
  drawStroke(ctx, { tool: 'tx', color: 'r', w: 12, s: 'div.' }, [40, 50], '#7e22ce');
  check(ctx.fillStyle === '#7e22ce', 'on a shared layer text takes the layer\'s colour');
}

// ── A marked copy (#reader-marked-pdf): where the picture of a page's marks sits in the PDF ──
{
  // The picture's corners in the PDF's own space: bottom left at (x, y), its width along the turned x axis.
  const corners = (rot: number, box = { x: 10, y: 20, width: 600, height: 800 }) => {
    const p = overlayPlace(rot, box), a = p.rotate * Math.PI / 180;
    const at = (u: number, v: number) => [Math.round(p.x + u * Math.cos(a) - v * Math.sin(a)), Math.round(p.y + u * Math.sin(a) + v * Math.cos(a))].join();
    // The shown page's top left, top right, bottom left: (0, height), (width, height), (0, 0) of the picture.
    return { p, topLeft: at(0, p.height), topRight: at(p.width, p.height), bottomLeft: at(0, 0) };
  };
  const r0 = corners(0), r90 = corners(90), r180 = corners(180), r270 = corners(270);
  check(r0.topLeft === '10,820' && r0.topRight === '610,820' && r0.bottomLeft === '10,20' && r0.p.width === 600, 'an upright page: the picture covers the crop box');
  check(r90.topLeft === '10,20' && r90.topRight === '10,820' && r90.bottomLeft === '610,20' && r90.p.width === 800 && r90.p.height === 600,
    'a page turned a quarter: what is shown top left is the PDF\'s bottom left, and the picture is as wide as the page is tall');
  check(r180.topLeft === '610,20' && r180.topRight === '10,20' && r180.bottomLeft === '610,820', 'a page turned upside down');
  check(r270.topLeft === '610,820' && r270.topRight === '610,20' && r270.bottomLeft === '10,820' && r270.p.width === 800, 'a page turned three quarters');
  check(overlayPlace(-90, { x: 0, y: 0, width: 1, height: 2 }).rotate === 270 && overlayPlace(450, { x: 0, y: 0, width: 1, height: 2 }).rotate === 90, 'any turn is one of the four');
}

// ── The file loads in plain Node: no imports ──
const source = readFileSync(new URL('./markings.ts', import.meta.url), 'utf8');
check(same(source.match(/^\s*import .*$/gm)?.map(l => l.trim()), ["import { STAMPS, type StampDef } from './stamps.ts';"]), 'markings.ts imports only the stamps');
const stampSource = readFileSync(new URL('./stamps.ts', import.meta.url), 'utf8');
check(!/^\s*import /m.test(stampSource) && !/^(for|while|if|new|[A-Za-z_$][\w$.]*\()/m.test(stampSource) && !/^export const STAMPS[^]*?^\];/m.exec(stampSource)?.[0].match(/\b[A-Z_]+\.[a-z]/),
  'stamps.ts imports nothing, runs nothing at import, and its table is literals');
// A shared file (RepertoireManager) imports this one. A statement that runs at
// import cannot be dropped by the bundler, so it would change the school build.
check(!/^(for|while|if|new|[A-Za-z_$][\w$.]*\()/m.test(source), 'markings.ts runs nothing at import');
const pagesSource = readFileSync(new URL('./partPages.ts', import.meta.url), 'utf8');
check(source.match(/^export .*from .*$/gm)?.join() === "export * from './partPages.ts';" && !/^\s*import |^(for|while|if|new|[A-Za-z_$][\w$.]*\()/m.test(pagesSource), 'partPages.ts, which it hands on, imports nothing and runs nothing');
// Nor does a top-level table read another's property (`INK.k`): the bundler keeps a property read, and the school's
// build changed when PALETTE did (#reader-palette). A table at the top level holds literals only.
check(!/^export const PALETTE[^]*?^\];/m.exec(source)?.[0].match(/\b[A-Z_]+\.[a-z]/), 'the palette is literals, so the school build drops it');

// ── The players' privacy page says so (#player-privacy): what is kept, who sees it, how long ──
{
  const privacy = readFileSync(new URL('../../public/PlayerPrivacy.tsx', import.meta.url), 'utf8');
  check(/<li>The marks you write on your parts, the names you give your layers, and which part and page each mark is on\.[^<]*come back on any phone or tablet you sign in on\.[^<]*stays stored, hidden, for at least 30 days[^<]*A layer you delete stays stored, hidden, so that you can put it back\.<\/li>/.test(privacy)
    && /<li>Your marks on your parts are shown only to you\. The office's screens do not show them\.<\/li>/.test(privacy)
    && /<li>Your marks on your parts stay while you are on the roster\. After your roster record is deleted they are kept for up to 400 days from the last one you wrote, in case you play with us again, and then deleted\. The pictures you put on your parts go with them\. Until then a picture stays stored, even one you erased or one on a piece you deleted\. Marks you sent to your section stay with the part\.<\/li>/.test(privacy),
    'the privacy page says the Hub keeps a player\'s marks, that only they see them, and when they are deleted');
  // ...and the pictures on them (#reader-pictures): what is kept, that only they see them, and that a section never does.
  check(/<li>The pictures you put on your parts: [^<]*made smaller on your phone or tablet first, then stored with your marks, and saved on your phone so it opens with no signal\. Signing out deletes it from the phone\.[^<]*<\/li>/.test(privacy)
    && /<li>The pictures you put on your parts are shown only to you, like your marks\. They are never sent to your section\.[^<]*<\/li>/.test(privacy),
    'the privacy page says what a picture on a part is, where it is kept, and that only its player sees it');
  check(TOMBSTONE_KEEP_MS === 30 * 24 * 3600 * 1000, 'the 30 days the privacy page names is the time an erased mark is kept');
}

// ── Erased marks a player can bring back (#reader-longtail) ──
{
  const NOW = 100 * TOMBSTONE_KEEP_MS, DAY = 86_400_000;
  const s = (t: number, x?: number): Stroke => ({ ...makeStroke('pen', 'k', [1, 1, 5, 5], t), ...(x === undefined ? {} : { x }) });
  const main = { live: s(1), week: s(2, NOW - 7 * DAY), old: s(3, NOW - 31 * DAY), junk: { x: NOW }, ahead: s(4, NOW + 5000) };
  const spill = { today: s(5, NOW - 1000) };
  const got = erasedStrokes(NOW, main, spill, undefined);
  check(same(got.map(([id]) => id), ['ahead', 'today', 'week']), 'the erased marks of the last 30 days, the newest erase first, from both of a page\'s docs; a live one, an older one and a broken one are left out');
  check(same(liveStrokes(applyPatch(main, { week: { x: null } })).map(([id]) => id), ['live', 'week']), 'bringing one back is the lifted tombstone: it draws again in its old place');
  check(erasedStrokes(NOW, undefined).length === 0, 'a page with no marks has none');
}

// ── The highlighter's colours are shown and named as they look (#hilite-colors) ──
check(swatchOf('hi', 'k').name === 'Yellow' && swatchOf('hi', 'k').fill === HILITE.k && swatchOf('hi', 'r').name === 'Pink' && swatchOf('pen', 'k').name === 'Black' && swatchOf('pen', 'k').fill === INK.k,
  'a highlighter swatch is yellow and says Yellow, never Black; the pen\'s stay ink');

// ── Shapes (#reader-shapes; Grant 2026-12-18: everything in Newzik). shapePts is how marks from before the 13 were drawn,
// so it never changes; what is drawn now is shapes.selfcheck.ts. ──
{
  const pts = (k: Parameters<typeof shapePts>[0], x0 = 100, y0 = 200, x1 = 160, y1 = 200) => shapePts(k, x0, y0, x1, y1, 1.4);
  check(pts('tuplet').join() === '100,206,100,200,160,200,160,206' && pts('tuplet', 100, 200, 130, 200)[1] === 203.8 && pts('tuplet', 160, 200, 100, 200)[1] === 194,
    'a tuplet bracket: hooks at both ends, down when drawn left to right (up the other way), an eighth of its length (at most 6)');
  const st = pts('staff', 160, 240, 100, 200), sy = [...new Set(st.filter((_, i) => i % 2))].sort((a, b) => a - b);
  check(st.length === 26 && sy.join() === '200,210,220,230,240' && st[0] === 100 && st[1] === 200 && st[24] === 100 && st[25] === 240
    && [0, 1, 2, 3, 4].every(i => st.some((v, j) => !(j % 2) && v === 100 && st[j + 1] === 200 + 10 * i) && st.some((v, j) => !(j % 2) && v === 160 && st[j + 1] === 200 + 10 * i)),
    'a staff fills the box: five lines evenly spaced, a barline at each end, whichever corner the drag began at');
  {
    // Hold still to snap a drawn shape (#reader-snap): each drawn with a little wobble, as a hand draws.
    const path = (f: (t: number) => [number, number], steps = 60, wob = 0) => {
      const xy: number[] = [];
      for (let i = 0; i <= steps; i++) { const [x, y] = f(i / steps); xy.push(x + (wob ? Math.sin(i * 1.7) * wob : 0), y + (wob ? Math.cos(i * 2.3) * wob : 0)); }
      return xy;
    };
    const poly = (pts: number[][], wob = 0) => path(t => {
      const segs = pts.length - 1, i = Math.min(segs - 1, Math.floor(t * segs)), f = t * segs - i;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
    }, 120, wob);
    const kind = (xy: number[]) => { const r = snapDrawn(xy, 6); return !r ? 'none' : r.kind === 'line' ? 'line' : `${r.pts.length / 2}${r.k ? 'k' : ''}`; };
    check(kind(poly([[0, 0], [60, 0], [60, 60], [0, 60], [0, 1]], 0.8)) === '5k' && kind(poly([[30, 0], [60, 0], [60, 60], [0, 60], [0, 0], [28, 0]], 0.8)) === '5k',
      'a drawn box held still becomes a clean box, begun at a corner or along a side');
    check(kind(path(t => [30 + 30 * Math.cos(t * 6.2), 30 + 30 * Math.sin(t * 6.2)], 80, 0.8)) === '49k' && kind(path(t => [30 + 32 * Math.cos(t * 6.1), 30 + 27 * Math.sin(t * 6.1)], 80, 1.5)) === '49k',
      'a drawn circle, even a sloppy one, becomes a clean circle');
    check(kind(poly([[0, 60], [30, 0], [60, 60], [2, 59]], 0.8)) === '4k' && kind(poly([[30, 60], [60, 60], [30, 0], [0, 60], [28, 60]], 0.8)) === '4k',
      'a drawn triangle becomes a clean triangle, begun at a corner or along a side');
    const hp = snapDrawn(poly([[80, 0], [0, 10], [80, 22]], 0.6), 6);
    check(!!hp && hp.kind === 'shape' && hp.k === 1 && hp.pts.length === 6 && Math.abs(hp.pts[2]) < 2 && hp.pts[0] > 75 && hp.pts[4] > 75 && hp.pts[1] < hp.pts[5]
      && Math.abs(Math.hypot(hp.pts[0] - hp.pts[2], hp.pts[1] - hp.pts[3]) - Math.hypot(hp.pts[4] - hp.pts[2], hp.pts[5] - hp.pts[3])) < 0.2 && kind(poly([[0, 0], [12, 4], [0, 8]], 0.2)) === '3k',
      'a drawn hairpin or accent becomes an even one: equal arms, in the order drawn');
    const sl = snapDrawn(path(t => [t * 100, -Math.sin(t * Math.PI) * 18], 60, 0.5), 6);
    check(!!sl && sl.kind === 'shape' && !sl.k && sl.pts.length === 50, 'a drawn arc becomes a clean slur (smooth, not cornered)');
    check(kind(poly([[0, 0], [0, 60], [60, 60]], 0.5)) === 'line' && kind(path(t => [t * 100, t * 10], 60, 1.2)) === 'line' && kind(poly([[0, 0], [2, 1]])) === 'none'
      && kind(poly([[0, 0], [40, 0], [40, 40], [80, 40], [80, 80], [0, 80], [0, 2]], 0.5)) === 'none',
      'an L or a wobbly line straightens as before; too small, or a closed line that is no box, circle or triangle (an L-shaped loop), stays as drawn');
    // Review cases: a box drawn a little tilted, a circle on a slant, a thin hairpin, a lopsided V, a circle gone round
    // too far or not quite far enough.
    const rot = (pts: number[][], deg: number) => { const a = (deg * Math.PI) / 180; return pts.map(([x, y]) => [50 + (x - 50) * Math.cos(a) - (y - 30) * Math.sin(a), 30 + (x - 50) * Math.sin(a) + (y - 30) * Math.cos(a)]); };
    const upright = (xy: number[]) => { const r = snapDrawn(xy, 6); return !!r && r.kind === 'shape' && r.pts.length === 10 && r.pts[1] === r.pts[3] && r.pts[0] === r.pts[6]; };
    check(upright(poly(rot([[0, 0], [60, 0], [60, 60], [0, 60], [0, 1]], 4), 0.8)) && upright(poly(rot([[0, 0], [120, 0], [120, 40], [0, 40], [0, 1]], 2), 1.5))
      && kind(poly(rot([[0, 0], [60, 0], [60, 60], [0, 60], [0, 1]], 20), 0.8)) === '5k' && !upright(poly(rot([[0, 0], [60, 0], [60, 60], [0, 60], [0, 1]], 20), 0.8))
      && kind(poly([[30, 0], [60, 30], [30, 60], [0, 30], [30, 1]], 0.8)) === '5k'
      && upright(poly(rot([[0, 0], [60, 0], [60, 60], [0, 60], [0, 1]], 2), 1.8)),
      'a box drawn a little tilted is made upright, jittery or not; one drawn on a slant, or a diamond, is made clean at its slant');
    const ell = (a: number, b: number, deg: number, turns: number) => { const r = (deg * Math.PI) / 180; return path(t => { const u = a * Math.cos(t * turns * 2 * Math.PI), v = b * Math.sin(t * turns * 2 * Math.PI); return [50 + u * Math.cos(r) - v * Math.sin(r), 50 + u * Math.sin(r) + v * Math.cos(r)]; }, 80, 0.8); };
    const tilt = snapDrawn(ell(20, 7.5, 30, 0.98), 6), far = tilt && tilt.kind === 'shape' ? Math.max(...tilt.pts.map((v, i) => (i % 2 ? 0 : Math.hypot(v - 50, tilt.pts[i + 1] - 50)))) : 0;
    check(kind(ell(20, 7.5, 30, 0.98)) === '49k' && kind(ell(30, 12.5, 35, 0.98)) === '49k' && Math.abs(far - 20) < 1 && kind(ell(30, 30, 0, 0.9)) === '49k' && kind(ell(30, 30, 0, 1.1)) === '49k',
      'a circle round notes on a slant becomes a clean ellipse at its slant (never a triangle), and one drawn a little short or a little past round is still a circle');
    check(kind(poly([[80, 0], [0, 8], [80, 16]], 0.4)) === '3k' && kind(poly([[200, 0], [0, 7], [200, 14]], 0.4)) === '3k' && kind(poly([[60, 0], [0, 5], [60, 10]], 0.4)) === '3k'
      && kind(poly([[0, 0], [50, 100], [60, 80]], 0.3)) === 'line' && kind(poly([[0, 0], [100, 0], [50, 0.5]], 0.2)) === 'line',
      'a thin hairpin snaps; a V with one long arm, or a line drawn back on itself, is never made even (it straightens)');
    // Second review: rounded and thin boxes, a loop with a tail, a crossed loop, a check mark.
    const rbox = (w: number, h: number, rad: number) => path(t => {
      const per = 2 * (w + h - 4 * rad) + 2 * Math.PI * rad, at0 = t * per, sides = [w - 2 * rad, h - 2 * rad, w - 2 * rad, h - 2 * rad];
      let d = at0, x = rad, y = 0;
      for (let q = 0; q < 4; q++) {
        const dir = [[1, 0], [0, 1], [-1, 0], [0, -1]][q], cx0 = [w - rad, w - rad, rad, rad][q], cy0 = [rad, h - rad, h - rad, rad][q];
        if (d <= sides[q]) { const st = [[rad, 0], [w, rad], [w - rad, h], [0, h - rad]][q]; return [st[0] + dir[0] * d, st[1] + dir[1] * d]; }
        d -= sides[q];
        if (d <= (Math.PI / 2) * rad) { const a = -Math.PI / 2 + (q * Math.PI) / 2 + d / rad; x = cx0 + rad * Math.cos(a); y = cy0 + rad * Math.sin(a); return [x, y]; }
        d -= (Math.PI / 2) * rad;
      }
      return [x, y];
    }, 160, 0.8);
    const isBox = (xy: number[]) => { const r = snapDrawn(xy, 6); return !!r && r.kind === 'shape' && r.pts.length === 10; };
    check(isBox(rbox(40, 40, 8)) && isBox(rbox(150, 40, 8)) && isBox(rbox(120, 30, 3)) && isBox(poly([[0, 12], [0, 0], [200, 0], [200, 24], [0, 24], [0, 13]], 0.6)) && isBox(poly([[0, 7], [0, 0], [200, 0], [200, 14], [0, 14], [0, 8]], 0.6)),
      'a box drawn with rounded corners, a long thin one, and one begun on its short side are each a clean box');
    const circ = path(t => [50 + 20 * Math.cos(t * 2 * Math.PI), 50 + 20 * Math.sin(t * 2 * Math.PI)], 60, 0.4);
    check(kind([...circ, ...path(t => [70 + 120 * t, 50], 20)]) === 'none' && kind([...circ, ...path(t => [70 + 10 * t, 50 + 3 * t], 3)]) === '49k' && kind(poly([[0, 0], [40, 40], [40, 0], [0, 30], [0, 1]], 0.4)) === 'none'
      && kind(poly([[0, 10], [5, 18], [20, 0]], 0.2)) === 'none' && kind(poly([[100, 0], [0, 8], [55, 12]], 0.3)) === 'none',
      'a circle with a long tail out to a remark stays as drawn (neither is lost); a crossed loop, a check mark and a lopsided hairpin stay as drawn');
    // Third review: going on round the loop is no tail, and a loop drawn round twice is still a circle.
    check(kind(ell(30, 30, 0, 1.5)) === '49k' && kind(ell(30, 30, 0, 2.03)) === '49k' && kind(ell(30, 30, 0, 3)) === '49k'
      && isBox(poly([[0, 0], [80, 0], [80, 40], [0, 40], [0, 0], [40, 0]], 0.6)),
      'a circle drawn round one and a half, two or three times is a circle; a box drawn on past its corner is a box');
  }
  check((['line', 'arrow', 'cresc', 'dim', 'slur', 'rect', 'oval', 'rectf', 'ovalf', 'staff', 'tuplet'] as const).every(k => pts(k, 100, 200, 101, 200.5).length === 0), 'a drag under two points is no shape');
  check(pts('line').join() === '100,200,160,200', 'a line is its two ends');
  const ar = pts('arrow');
  check(ar.length === 10 && ar[2] === 160 && ar[3] === 200 && ar[6] === 160 && ar[4] < 160 && ar[8] < 160 && ar[5] < 200 && ar[9] > 200,
    'an arrow: the shaft, then a barb each side of its tip, pointing the way it was drawn');
  const cr = pts('cresc'), dm = pts('dim');
  check(cr.length === 6 && cr[2] === 100 && cr[3] === 200 && cr[0] === 160 && cr[4] === 160 && cr[1] === 191 && cr[5] === 209 && pts('cresc', 100, 200, 130, 200)[1] === 195,
    'a crescendo opens from where the drag began to where it ended, a sixth of its length each side');
  check(dm.length === 6 && dm[2] === 160 && dm[0] === 100 && Math.abs(dm[1] - 200) === 9 && Math.abs(dm[5] - 200) === 9,
    'a diminuendo closes toward where the drag ended (opening capped at 9 points)');
  const sl = pts('slur'), back = pts('slur', 160, 200, 100, 200);
  const ys = (l: number[]) => l.filter((_, i) => i % 2);
  check(sl.length === 50 && Math.min(...ys(sl)) < 195 && Math.max(...ys(sl)) <= 200 && Math.max(...ys(back)) > 205,
    'a slur bows up drawn left to right, down drawn right to left');
  check(pts('rect', 160, 240, 100, 200).join() === '100,200,160,200,160,240,100,240,100,200', 'a box is closed, whichever corner the drag began at');
  const ov = pts('ovalf', 100, 200, 160, 240), oy = ys(ov), ox = ov.filter((_, i) => !(i % 2));
  check(ov.length === 98 && Math.min(...ox) >= 99.9 && Math.max(...ox) <= 160.1 && Math.min(...oy) >= 199.9 && Math.max(...oy) <= 240.1 && ov[0] === ov[96] && ov[1] === ov[97],
    'a circle fills the box it was dragged across, closed');
  const line = newShape('line', 'r', 100, 200, 160, 200, 5, 2), slur = newShape('slur', 'k', 100, 200, 160, 200, 5)!, box = newShape('rectf', '#15803d', 100, 200, 160, 240, 5, 2, 0.4)!;
  check(!!line && line.tool === 'pen' && line.k === 1 && line.f === undefined && line.w === 2 && isStroke(line)
    && slur.k === undefined && box.k === 1 && box.f === 1 && box.a === 0.4 && isStroke(box) && newShape('line', 'k', 1, 1, 1, 2, 5) === null,
    'a shape is kept as a pen line: straight joins (but a slur), filled for the filled ones, in the pen\'s colour, width and opacity');
  check(!isStroke({ ...box, k: 2 }) && !isStroke({ ...box, f: true }), 'a corner or fill flag is 1 or absent, nothing else');
  check(hitsStroke(box, 130, 220, 0) && !hitsStroke(newShape('rect', 'k', 100, 200, 160, 240, 5, 2)!, 130, 220, 0) && hitsStroke(newShape('rect', 'k', 100, 200, 160, 240, 5, 2)!, 100.5, 220, 0),
    'a filled shape is found anywhere inside it; an empty one only on its edge');
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, { get: (o, k: string) => (k in o ? o[k] : () => { calls.push(k); }), set: (o, k: string, v) => { o[k] = v; return true; } });
  const solid = newShape('rectf', '#15803d', 100, 200, 160, 240, 5, 2)!;
  drawStroke(ctx as never, solid, decodePts(solid.pts));
  const sharp = !calls.includes('quadraticCurveTo') && calls.filter(c => c === 'lineTo').length === 4 && calls.includes('closePath') && calls.includes('fill') && !calls.includes('stroke');
  calls.length = 0;
  drawStroke(ctx as never, box, decodePts(box.pts));
  const faint = calls.includes('fill') && !calls.includes('stroke');
  calls.length = 0;
  drawStroke(ctx as never, slur, decodePts(slur.pts));
  check(sharp && faint && calls.includes('quadraticCurveTo') && !calls.includes('fill'),
    'a shape is drawn corner to corner (a filled one filled only, at any opacity: no darker rim, no jump in size); a slur is drawn smooth');
}

// ── The Select tool (#reader-select; Grant 2026-12-18: everything in Newzik) ──
{
  const line = makeStroke('pen', 'k', [100, 100, 150, 130, 200, 100], 1), mf = makeStamp('mf', 'k', 300, 300, 2), tx = makeText('div.', 'k', 50, 400, 3, 20);
  const lb = markBox(line);
  check(decodePts(line.pts).length === 6, 'the test line keeps its three points');
  check(lb.x0 === 100 - line.w / 2 && lb.x1 === 200 + line.w / 2 && lb.y0 === 100 - line.w / 2, 'a line\'s box is its points with its width');
  const sb = markBox(mf), want = stampBox('mf', mf.w);
  check(!!want && Math.abs(sb.x1 - sb.x0 - want.w) < 1e-9 && (sb.x0 + sb.x1) / 2 === 300, 'a stamp\'s box is the box it is drawn in, on its point');
  check(markBox(tx!).x0 === 50 && markBox(tx!).x1 > 50, 'text\'s box starts at its point');
  const all = boxOf([line, mf]);
  check(!!all && all.x0 === lb.x0 && all.x1 === sb.x1 && boxOf([]) === null, 'the box round several marks, none for none');
  const square = [0, 0, 250, 0, 250, 250, 0, 250];
  check(inPoly(10, 10, square) && !inPoly(260, 10, square) && !inPoly(-1, 5, square), 'a point in or out of a lasso');
  check(inPoly(1, 5, [0, 0, 10, 10, 10, 0, 0, 10]) && !inPoly(5, 1, [0, 0, 10, 10, 10, 0, 0, 10]), 'a lasso that crosses itself: even-odd');
  const list: [string, Stroke][] = [['l', line], ['m', mf], ['t', tx!]];
  check(same(lassoed(list, square), ['l']) && same(lassoed(list, [0, 0, 400, 0, 400, 500, 0, 500]), ['l', 'm', 't']), 'a lasso takes the marks inside it');
  // Any part of a mark is all of it (#reader-select-part).
  const loop = (x: number, y: number, r: number) => [x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r];
  check(same(lassoed(list, loop(100, 100, 4)), ['l']), 'a loop round one end of a line takes it');
  const bar = makeStroke('pen', 'k', [0, 500, 400, 500], 1);
  check(decodePts(bar.pts).length === 4 && same(lassoed([['b', bar]], loop(200, 500, 10)), ['b']), 'a loop round the middle of a two-point line takes it, though no point is inside');
  check(same(lassoed([['b', bar]], [200, 480, 200, 520]), ['b']) && same(lassoed([['b', bar]], [0, 0, 1, 1]), []), 'a quick slash takes what it crosses');
  check(same(lassoed([['b', bar]], loop(200, 500 - bar.w / 2 - 5, 4)), []) && same(lassoed([['b', bar]], loop(200, 500 - bar.w / 2 - 3, 4)), ['b']), 'the line\'s width counts, and a near miss takes nothing');
  const arch = makeStroke('pen', 'k', [100, 600, 200, 500, 300, 600], 1);
  check(same(lassoed([['a', arch]], loop(188, 537, 3)), ['a']), 'the line is taken where it is drawn, a curve, not along its stored points');
  const ring = { ...bar, k: 1 as const, pts: encodePts([300, 300, 500, 300, 500, 500, 300, 500, 300, 300]) };
  check(same(lassoed([['o', ring]], loop(400, 400, 30)), []) && same(lassoed([['o', { ...ring, f: 1 as const }]], loop(400, 400, 30)), ['o']),
    'a loop in the empty middle of a shape takes nothing; in a filled one it takes it');
  const mb = markBox(mf);
  check(same(lassoed([['m', mf]], loop(mb.x1 + 2, 300, 3)), ['m']) && same(lassoed([['m', mf]], loop(mb.x1 + 8, 300, 3)), []), 'a loop over the edge of a stamp takes it');
  const two = { ...tx!, s: 'div.\nunis.' };
  check(same(lassoed([['t', two]], loop(55, 400 + two.w * 1.2, 3)), ['t']) && same(lassoed([['t', tx!]], loop(55, 400 + two.w * 1.2, 3)), []), 'a second line of words is part of them');
  const mv = moved(line, 10, -5);
  check(same(decodePts(mv.pts), [110, 95, 160, 125, 210, 95]) && mv.w === line.w, 'a move shifts every point and keeps the width');
  const big = moved(mf, 0, 0, 2, 300, 300);
  check(same(decodePts(big.pts), [300, 300]) && big.w === mf.w * 2, 'a stamp scaled about its own point stays put and doubles');
  const grown = moved(line, 0, 0, 2, 100, 100);
  check(same(decodePts(grown.pts), [100, 100, 200, 160, 300, 100]) && grown.w === line.w * 2, 'a line scaled about a corner grows from it, and its width with it');
  {
    const tx = makeText('rit.', 'k', 10, 10, 5)!;
    const out = applyPatch({ a: tx }, { a: { s: 'a tempo' } }).a as Stroke;
    check(out.s === 'a tempo' && out.pts === tx.pts && out.color === 'k' && isStroke(out), 'changing typed words changes only the words (#reader-text-edit)');
  }
  {
    // The precise eraser (#reader-eraser): a line cut where it crosses the circle, in runs; missed: null; all inside: [].
    const line = [0, 0, 100, 0];
    const mid = cutLine(line, 50, 0, 10);
    check(!!mid && mid.length === 2 && mid[0].join() === '0,0,40,0' && mid[1].join() === '60,0,100,0', 'rubbing the middle of a line leaves its two ends, cut at the circle');
    check(cutLine(line, 50, 30, 10) === null && JSON.stringify(cutLine(line, 50, 0, 80)) === '[]' && JSON.stringify(cutLine([5, 5], 5, 5, 1)) === '[]' && cutLine([5, 5], 50, 50, 1) === null
      && JSON.stringify(cutLine([50, 50, 50, 50], 50, 50, 5)) === '[]' && cutLine([50, 50, 50, 50], 80, 50, 5) === null
      && sameLine([0, 0, 39.9, 0], [0, 0, 40, 0]) && !sameLine([0, 0, 39.5, 0], [0, 0, 40, 0]) && !sameLine([0, 0], [0, 0, 1, 1]),
      'a circle that misses the line changes nothing; one that covers it takes it all, a dot too');
    const end = cutLine([0, 0, 50, 0, 100, 0], 0, 0, 10);
    check(!!end && end.length === 1 && end[0].join() === '10,0,50,0,100,0', 'rubbing an end shortens the line, its other points kept');
    const bend = cutLine([0, 0, 50, 0, 50, 50], 50, 0, 5);
    check(!!bend && bend.length === 2 && bend[0].join() === '0,0,45,0' && bend[1].join() === '50,5,50,50', 'rubbing a corner cuts both sides of it');
    check(cutsPart(makeStroke('pen', 'k', [0, 0, 9, 9], 1)) && !cutsPart(newShape('rectf', 'k', 0, 0, 9, 9, 1)!) && !cutsPart(makeText('x', 'k', 0, 0, 1)!),
      'the precise eraser cuts pen and highlighter lines; filled shapes, words and stamps go whole');
  }
  check(WIDTH_RANGE.pen[1] === 10 && MIN_ALPHA === 0.05 && PEN_ALPHA === 0.1, 'a pen line can be up to 10 points thick, and a mark as faint as 5%; a saved pen is 10% at least until no old copy drops it (#reader-pens)');
  check(moved(mf, 0, 0, 100, 0, 0).w === WIDTH_RANGE.st[1] && moved(line, 0, 0, 0.001, 0, 0).w === WIDTH_RANGE.pen[0], 'a scaled width stays in its tool\'s range');
  const copy = pasted({ ...mf, x: 5 }, 12, 12, 99);
  check(copy.x === undefined && copy.t === 99 && same(decodePts(copy.pts), [312, 312]) && copy.g === 'mf' && isStroke(copy), 'a pasted copy is a live mark, moved, with its own time');
  // A recolour is one field each, and back to the tool's own opacity is a removed field.
  check(same(pageWrite({ s1: { color: '#16a34a', a: null } }, 'DEL'), { strokes: { s1: { color: '#16a34a', a: 'DEL' } } }), 'a recolour writes only color and a');
  const re = applyPatch({ s1: { ...line, a: 0.5 } }, { s1: { color: 'r', a: null } });
  check((re.s1 as Stroke).color === 'r' && (re.s1 as Stroke).a === undefined && isStroke(re.s1), 'a recoloured mark keeps everything else');
}

// ── Size, colour and opacity (#reader-width, #reader-palette, #reader-opacity; Grant 2026-12-18) ──
{
  // Size: any width inside the tool's range, kept on the stroke, so every reader and every copy draws it from the stroke alone.
  check(makeStroke('pen', 'k', [1, 1, 9, 9], 1).w === WIDTH.pen && makeStamp('mf', 'k', 1, 1, 1).w === WIDTH.st && makeText('x', 'k', 1, 1, 1)?.w === WIDTH.tx,
    'with no size, a mark is as it always was');
  check(makeStroke('pen', 'k', [1, 1, 9, 9], 1, 3.14).w === 3.1 && makeStroke('hi', 'k', [1, 1], 1, 99).w === WIDTH_RANGE.hi[1] && makeStroke('pen', 'k', [1, 1], 1, 0).w === WIDTH_RANGE.pen[0],
    'a picked width is kept in tenths of a point, inside the tool\'s range');
  check(makeStamp('ff', 'k', 1, 1, 1, 30).w === 30 && makeText('div.', 'k', 1, 1, 1, 20)?.w === 20, 'a stamp and a line of text take a size too');
  check((Object.keys(WIDTH_RANGE) as (keyof typeof WIDTH_RANGE)[]).every(t => WIDTH_RANGE[t][0] > 0 && WIDTH_RANGE[t][1] <= 40 && WIDTH[t] >= WIDTH_RANGE[t][0] && WIDTH[t] <= WIDTH_RANGE[t][1]),
    'every range holds its tool\'s own width and never passes what isStroke reads (40)');
  check(clampWidth('pen', Number.NaN) === WIDTH.pen, 'a width that is not a number is the tool\'s own');
  // Colour: every main colour for every marking tool, a hex kept as itself; the three letters still read as they always did.
  check(PALETTE.length >= 10 && ['Black', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Pink', 'Brown', 'Gray'].every(n => PALETTE.some(h => h.name === n)),
    'the palette has every main colour');
  check(PALETTE.every(h => isColor(h.ink) && isColor(h.hi) && h.ink !== h.hi) && new Set(PALETTE.flatMap(h => [h.ink, h.hi])).size === PALETTE.length * 2,
    'each colour has its own ink and its own highlighter shade, all stored as #rrggbb');
  check(PALETTE.every(h => h.ink !== '#15803d' && h.ink !== '#7e22ce'), 'no colour of a player\'s is a shared layer\'s own green or purple');
  check(paintOf('pen', 'k') === INK.k && paintOf('hi', 'k') === HILITE.k && paintOf('hi', '#4ade80') === '#4ade80' && swatchOf('hi', '#4ade80').name === 'Green' && swatchOf('pen', '#123456').name === 'Custom colour',
    'a letter paints as it always did, a hex as itself, named from the palette or as a custom colour');
  // A pick of black, red or blue (a highlighter's yellow, pink or blue) is kept as its letter: a build from before the
  // palette reads those marks (#reader-palette review, 2026-12-18).
  check(makeStroke('pen', '#d11a2a', [1, 1], 1).color === 'r' && makeStroke('hi', '#facc15', [1, 1], 1).color === 'k' && makeStroke('hi', '#38bdf8', [1, 1], 1).color === 'b'
    && makeStamp('mf', '#111111', 1, 1, 1).color === 'k' && makeText('x', '#1d4ed8', 1, 1, 1)?.color === 'b' && makeStroke('pen', '#16a34a', [1, 1], 1).color === '#16a34a'
    && makeStroke('hi', '#d11a2a', [1, 1], 1).color === '#d11a2a',
    'the three old colours are kept as their letters, for each tool\'s own shade; any other colour as its hex');
  for (const c of ['#4ade80', '#abcdef'] as const) check(isStroke(makeStroke('hi', c, [1, 1, 9, 9], 1)) && isStroke(makeStamp('f', c, 1, 1, 1)), `a mark in ${c} is a mark`);
  for (const c of ['#ABCDEF', '#abc', 'green', 'x', 5]) check(!isStroke({ ...makeStroke('pen', 'k', [1, 1], 1), color: c }), `not a colour: ${c}`);
  // Opacity: the tool's own is not stored; anything else is, in hundredths, from 0.1 to 1. White-out is always solid.
  check(makeStroke('pen', 'k', [1, 1], 1, undefined, 1).a === undefined && makeStroke('hi', 'k', [1, 1], 1, undefined, ALPHA.hi).a === undefined,
    'a mark at its tool\'s own opacity stores none (old builds read it as before)');
  check(makeStroke('pen', 'k', [1, 1], 1, undefined, 0.333).a === 0.33 && makeStroke('pen', 'k', [1, 1], 1, undefined, 0).a === MIN_ALPHA && makeStamp('p', 'k', 1, 1, 1, undefined, 0.5).a === 0.5,
    'a picked opacity is kept in hundredths, never below the least');
  check(makeStroke('wo', 'k', [1, 1], 1, undefined, 0.2).a === undefined && keptAlpha('wo', 0.5) === undefined && alphaOf({ tool: 'wo', a: 0.2 }) === 1, 'white-out is always solid');
  for (const a of [0, 0.04, 1.5, '0.5']) check(!isStroke({ ...makeStroke('pen', 'k', [1, 1], 1), a }), `not an opacity: ${a}`);
  const seen: number[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => (k in o ? o[k] : () => { if (k === 'stroke' || k === 'fill' || k === 'fillText') seen.push(o.globalAlpha as number); }),
    set: (o, k: string, v) => { o[k] = v; return true; },
  }) as unknown as Parameters<typeof drawStroke>[0];
  drawStroke(ctx, makeStroke('pen', '#ea580c', [1, 1, 9, 9], 1, 2, 0.4), [1, 1, 9, 9]);
  drawStroke(ctx, makeStroke('hi', 'k', [1, 1, 9, 9], 1), [1, 1, 9, 9]);
  drawStroke(ctx, makeStamp('stac', 'k', 1, 1, 1, undefined, 0.6), [1, 1]);
  drawStroke(ctx, makeText('arco', 'k', 1, 1, 1, undefined, 0.7)!, [1, 1]);
  check(same(seen, [0.4, ALPHA.hi, 0.6, 0.7]), 'a pen line, a highlighter, a stamp and text each draw at their own opacity');
}

// ── Pen or finger (#pen-finger, Grant 2026-12-18): a concertmaster tapped Mark and his finger did nothing ──
{
  const role = (kind: string, fingers: number, penSeen: boolean, marking: boolean, drawing?: string) => pointerRole(kind, fingers, penSeen, marking, drawing).role;
  // 1. Both write, with no button but Mark.
  check(role('pen', 1, false, false) === 'ink' && role('pen', 1, true, true) === 'ink', 'rule 1: a stylus writes at any time, Mark on or off');
  check(role('touch', 1, false, true) === 'ink' && role('mouse', 1, false, true) === 'ink', 'rule 1: with Mark on, one finger (or the mouse) writes, with no other button');
  check(role('touch', 1, false, false) === 'move' && role('mouse', 1, true, false) === 'move', 'Mark off (or concert mode): a finger turns and moves, never writes');
  // 2. A stylus seen: it writes, the hand moves the page, a palm does neither.
  check(role('touch', 1, true, true) === 'move' && role('touch', 2, true, true) === 'move', 'rule 2: once a stylus is seen, one finger drags or turns and two pinch');
  check(same(pointerRole('touch', 1, true, true, 'pen'), { role: 'none', drop: false }), 'rule 2: a finger down while the stylus draws is the hand holding it: nothing, and the stroke goes on');
  check(handTurns(5000, 4000, false) === null && handTurns(5000, 900, true) === null, 'rule 2: a resting palm never turns, still or sliding');
  check(handTurns(100, 120, false) === null && handTurns(PALM_MS - 1, 120, false) === null, 'rule 2: a touch just after the stylus is the palm, however quick');
  check(handTurns(5000, 120, false) === 'tap' && handTurns(5000, 400, true) === 'swipe' && handTurns(5000, TAP_MS + 1, false) === 'swipe',
    'rule 2: a quick still touch may tap the side to turn, a quick swipe may turn, a slower touch only swipes');
  // 3. No stylus seen: one finger writes; two move, zoom or turn and drop what the first began.
  check(same(pointerRole('touch', 2, false, true, 'touch'), { role: 'move', drop: true }), 'rule 3: a second finger moves the page and drops the first finger\'s stroke');
  check(role('touch', 2, false, true) === 'move' && role('touch', 3, false, true) === 'move', 'rule 3: more than one finger never writes');
  // 4. The stylus lands: it writes, a finger's stroke under the hand is dropped, and from then on rule 2.
  check(same(pointerRole('pen', 1, false, true, 'touch'), { role: 'ink', drop: true }), 'rule 4: the stylus landing drops the stroke a palm started and writes');
  check(!pointerRole('pen', 1, true, true, 'pen').drop && !pointerRole('touch', 1, false, true).drop, 'nothing is dropped unless a finger was drawing');
  // ...for that reading only: never kept on the device (a stored flag is what stopped the finger before), and no finger button.
  const reader = readFileSync(new URL('./PartReader.tsx', import.meta.url), 'utf8');
  check(/const \[pencil, setPencil\] = useState\(false\);/.test(reader) && !/hub\.partReader\.pencil|PENCIL_KEY/.test(reader), 'rule 4: a stylus seen is kept for the reading only, never on the device');
  check(!/Write with a finger|<Hand /.test(reader), 'no button to make a finger write');
  check(/pointerRole\(e\.pointerType, /.test(reader) && /handTurns\(e\.timeStamp - lastPen\.current, held, g\.moved\)/.test(reader), 'the reader asks pointerRole and handTurns, not a copy of them');

  // ── Marks in a concert book (#book-marks) ──
  // A TACET page takes no marks and SAYS so: in startInk, the one place every writing pointer goes, never a silent pen.
  check(/if \(!p\?\.g\.ref\) \{ if \(p\) \{ stopFirstOff\(\);[^\n]*if \(draw && onPart\) setOtherPart\(order\?\.rows\[page\]\?\.path \? BLANK_NOTE : TACET_NOTE\);[^\n]*else setTacetTry\(page\); offAtLift\.current = false;[^\n]*\} return false; \}/.test(reader), 'a pen or finger on a TACET page is refused in startInk, and the reader is told which page');
  check(/const TACET_NOTE = 'Tacet page: you do not play this piece, so there is nothing here to write on\.';/.test(reader)
    && /\{!concert && !draw && tacetTry === page && <p className="dir-part-reader-hint" role="status">\{noMarks\}<\/p>\}/.test(reader) && /const noMarks = onFront \? FRONT_NOTE : onBlank \? BLANK_NOTE : TACET_NOTE;/.test(reader)
    && /const nowhere = draw && !onPart && tacetTry === page \? noMarks : '';/.test(reader) && /\{liesOver\(inkNote\) \? noteSaid\(inkNote, pencil\) : nowhere\}/.test(reader), 'a TACET page says why nothing writes there, with Mark off and while marking');
  // While marking in a book, a screen reader is told which part the pen is on: marks are the part's. The page itself prints it.
  check(/`Writing on \$\{penName\}\$\{book \? `, \$\{partSaid\}` : ''\}\. /.test(reader)
    && /const partSaid = book && partName \? partName : 'this part';/.test(reader), 'marking in a book says the part the pen is on to a screen reader');
  check(/on \$\{every \? `every page \$\{order \? 'shown ' : ''\}of \$\{partSaid\}` : 'this page'\}\?/.test(reader) && /made on an older copy of \{\(book && marks\?\.parts\.find\(p => p\.path === ref\.path\)\?\.part\) \|\| 'this part'\}/.test(reader),
    'Clear part and the older-copy notice name the part in a book');
  // The pen is found: "you can write on this", and Mark in the accent, until the player writes once, opens the tools or says Got it.
  check(/const MARK_TIP_KEY = 'hub\.partReader\.markTip';/.test(reader) && /const \[markTip, setMarkTip\] = useState\(markTipDue\);/.test(reader), 'the write-on-it tip is kept per device');
  check(/tipDone\(\); \/\/ not as the pen lands[^\n]*\n\s*lifted\.current = null;/.test(reader) && /if \(draw\) letSettle\(\); else tipDone\(\);/.test(reader) && /onClick=\{\(\) => gotIt\(tipDone\)\}>Got it<\/button>/.test(reader),
    'the tip goes at the end of the first mark (a Pencil with Mark off too), at Mark, or at Got it');
  // #reader-colors: Mark is ALWAYS the one filled button of the top bar, and Done the one filled button of the marking bar, both
  // in the marking colour, so the way in and the way out of marking are plain.
  const css = readFileSync(new URL('./member.css', import.meta.url), 'utf8');
  check(/<button className="dir-tool-btn dir-part-reader-markbtn dir-part-reader-icon" style=\{action\} onClick=\{\(\) => toggleMark\(\)\}/.test(reader)
    && /\.dir-part-reader-acts > \.dir-part-reader-markbtn \{ background: var\(--rd-mark\) !important; color: var\(--rd-mark-ink\) !important; \}/.test(css)
    && /\.dir-part-reader-tools \.dir-part-reader-done \{[^}]*background: var\(--rd-mark\); color: var\(--rd-mark-ink\);/.test(css),
    'Mark and Done are filled in the marking colour');
  check(/\{!concert && !draw && !hint && WRITES && marks && ready && markTip && \(/.test(reader), 'the tip is never shown in concert mode, or where nothing can be written');
}

// ── Pen test (#pen-test): a number for the ink, for the Pencil test on a real iPad (docs/fair-copy/pencil-test.md) ──
{
  check(same(penRate({ n: 241, events: 120, t0: 1000, t1: 2000, paint: 30, draws: 60, ahead: 2.4, wait: 540, late: 41.2 }), { points: 240, events: 120, paintMs: 0.5, ahead: 2, waitMs: 9, lateMs: 41 }),
    'a one-second line of 241 points in 120 events is 240 points and 120 events a second, 0.5 ms of drawing each, and the ink 9 ms after the pen, 41 at most');
  const few = { n: 1, events: 0, t0: 5, t1: 5, paint: 0, draws: 0, ahead: 0, wait: 0, late: 0 };
  check(penRate(few) === null && penRate({ ...few, n: 40, events: 10, t0: 0, t1: 249, paint: 1, draws: 1 }) === null,
    'a dot or a flick is too short to say: no number, and the readout keeps the line before');
  const reader = readFileSync(new URL('./PartReader.tsx', import.meta.url), 'utf8');
  check(/ink\.guess = \(lookAhead \|\| !penTest\) && !concert && plain && ours && ink\.step && /.test(reader),
    'the line is drawn ahead of the tip for everyone (#reader-pen-lag), never in concert mode, only on a plain line, and never by another touch\'s points');
  check(/const ours = !last \|\| Math\.hypot\(last\.clientX - e\.clientX, last\.clientY - e\.clientY\) < STRAY_PX, samples = ours \? all : \[\];/.test(reader), 'a palm\'s samples on the Pencil\'s event are left out: the event itself is the line');
  check(/if \(began - \(g\.came \?\? 0\) > AHEAD_MS\) g\.guess = undefined;/.test(reader) && /if \(g\.guess\?\.length\) liveSoon\(\);/.test(reader), 'a pen that says no more takes the line ahead of it back, and then nothing is drawn');
  check(/const plain = !ink\.rub && !ink\.put && !ink\.sel && !ink\.shape && !ink\.straight && !ink\.snap && \(ink\.tool === 'pen' \|\| ink\.tool === 'hi'\);/.test(reader),
    'a plain line is the pen or the highlighter: not the eraser, a stamp, a selection, a shape, or a line made straight or clean');
  const uses = reader.split('\n').filter(l => /\.guess\b/.test(l));
  check(uses.length === 5 && uses.every(l => /ink\.guess = |smooth\(g\.xy, tool\)\.concat\(g\.guess \?\? \[\]\)|t\.ahead = Math\.max|g\.guess = undefined;|if \(g\.guess\?\.length\) liveSoon\(\);/.test(l)),
    'points ahead of the tip are drawn and never kept, and the real line is cleaned without them, so they never move it');
  check(/\{!concert && penTest && <p /.test(reader), 'the pen test says nothing in concert mode');
  check(/marks\?\.ownerId\.startsWith\('staff:'\) && <Opt Icon=\{Gauge\} word="Pen test"/.test(reader), 'the pen test is offered to the office only, not on every player\'s File panel');
}

// ── The line drawn a little ahead of the pen (#reader-pen-lag): never far off the way the pen then goes ──
{
  const near = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  const far = (a: readonly number[], x: number, y: number) => Math.hypot((a[a.length - 2] ?? x) - x, (a[a.length - 1] ?? y) - y);
  check(near(aheadOf([0, 0, 5, 0], [5, 0], [5, 0], [9, 0], 12), [9, 0]) && near(aheadOf([0, 0, 5, 0], [5, 0], [5, 0], [30, 0], 12), [10, 0]), 'straight on: to the guess, and no farther than the pen has just come');
  check(near(aheadOf([0, 0, 50, 0], [50, 0], [50, 0], [90, 0], 12), [62, 0]), 'a fast pen: never farther than the most');
  check(near(aheadOf([0, 0, 2, 0], [2, 0], [4, 0], [9, 0], 12), [3, 0]), 'a slowing pen: less than it has just come');
  check(!aheadOf([0, 0, 0, 5], [0, 5], [5, 0], [0, 9], 12).length && !aheadOf([0, 0, 5, 0], [5, 0], [-5, 0], [9, 0], 12).length, 'a sharp turn, or back on itself: nothing');
  check(!aheadOf([0, 0, 5, 0], [5, 0], [5, 0], [5, 9], 12).length && !aheadOf([0, 0, 5, 0], [5, 0], [5, 0], [-200, 300], 12).length, 'a guess that leaves the way of the pen (a palm\'s) is not drawn');
  check(!aheadOf([0, 0, 0, 0], [0, 0], [5, 0], [9, 0], 12).length && !aheadOf([0, 0, 5, 0], [5, 0], [0, 0], [9, 0], 12).length && !aheadOf([0, 0, 5, 0], [5, 0], [5, 0], [], 12).length, 'a pen at rest, one just begun, or no guess: nothing');
  // A hand's lines as an iPad sends them, 4 points an event, 60 events a second, guessed on as straight as the pen was going, 20 ms:
  // how far the end of what is drawn ever lies from the way the pen really goes on, and how much is taken back as it lifts.
  const worst = (at: (t: number) => readonly [number, number], secs: number) => {
    let off = 0, back = 0, was: [number, number] = [0, 0];
    const xy = [...at(0)];
    for (let t = 1 / 60; t <= secs + 1e-9; t += 1 / 60) {
      const [fx, fy] = xy.slice(-2);
      for (const k of [3, 2, 1, 0]) xy.push(...at(t - k / 240));
      const [x, y] = xy.slice(-2), now: [number, number] = [x - fx, y - fy], [bx, by] = at(t - 1 / 240), v = [(x - bx) * 240, (y - by) * 240];
      const g = aheadOf(xy, now, was, [x + v[0] * 0.01, y + v[1] * 0.01, x + v[0] * 0.02, y + v[1] * 0.02], AHEAD_PX), ex = g[g.length - 2] ?? x, ey = g[g.length - 1] ?? y;
      let d = Infinity;
      for (let u = t - 1 / 60; u <= t + 0.04; u += 1 / 2000) { const [px, py] = at(u); d = Math.min(d, Math.hypot(px - ex, py - ey)); }
      off = Math.max(off, d); back = far(g, x, y); was = now;
    }
    return { off, back };
  };
  const ease = (u: number) => u * u * (3 - 2 * u);
  // A letter: round, 20 px high, five a second. A zigzag of sharp corners. A stroke that slows to its end.
  const o = worst(t => [40 * t + 10 * Math.cos(t * 31), 10 * Math.sin(t * 31)], 1), z = worst(t => { const u = (t * 6) % 2; return [200 * t, 30 * (u < 1 ? ease(u) : ease(2 - u))]; }, 1), e = worst(t => [150 * ease(Math.min(1, t / 0.25)), 0], 0.25);
  check(o.off < 1.5 && z.off < 1.5, `small round letters and sharp corners show no hook: off the line by ${o.off.toFixed(2)} and ${z.off.toFixed(2)} px at most`);
  check(e.off < 2 && e.back < 1, `a stroke that slows as it ends is hardly overshot: ${e.off.toFixed(2)} px, ${e.back.toFixed(2)} taken back at the lift`);
}

// ── Where the marking tools sit (#reader-toolbar) and how they are thrown (#reader-throw): floating, up and down only, always wholly on screen ──
{
  const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
  type Area = ReturnType<typeof barArea>;
  // A phone on its side, the notch on the left: the page's stage, clear of the notch and the home bar.
  const side = barArea(box(0, 48, 844, 290), box(47, 0, 750, 369));
  check(same(side, box(47 + BAR_EDGE, 48 + BAR_EDGE, 750 - 2 * BAR_EDGE, 290 - 2 * BAR_EDGE)), 'the tools keep clear of the notch, on the page\'s stage');
  check(same(barArea(box(0, 0, 10, 10), box(50, 50, 10, 10)), box(54, 54, 0, 0)), 'an area with no room is empty, never less');
  // A phone standing up: the home bar under the stage's foot.
  const area = barArea(box(0, 100, 390, 640), box(0, 47, 390, 763));
  const bar = { w: 300, h: 52 }, top = area.y, low = area.y + area.h - 52;
  check(same(barAt(BAR_START, area, bar), { x: area.x + (area.w - 300) / 2, y: low }), 'they start floating along the bottom, in the middle');
  check(same(barAt(0, area, bar), { x: area.x + (area.w - 300) / 2, y: top }), 'Top: in the middle of the top edge');
  // Every place, on either screen, at any size: wholly inside, in the middle across. (placeTools caps them at the area.)
  let out = 0;
  for (const at of [0, 0.02, 0.5, 0.97, 1]) for (const a of [area, side] as Area[]) for (const w of [300, 900]) {
    const z = { w: Math.min(w, a.w), h: 52 }, p = barAt(at, a, z);
    if (p.x < a.x - 1e-9 || p.y < a.y - 1e-9 || p.x + z.w > a.x + a.w + 1e-9 || p.y + z.h > a.y + a.h + 1e-9 || Math.abs(p.x + z.w / 2 - a.x - a.w / 2) > 1e-9) out++;
  }
  check(out === 0, `every place, on any screen, is wholly on it and in the middle across (${out} off)`);
  check(barKeep(5000, bar, area) === low && barKeep(-500, bar, area) === top && barKeep(300, { h: 5000 }, area) === top, 'dragged past the page: held at its edge; too tall for it, at its top');
  check(barAt(1, side, bar).y === side.y + side.h - 52 && barAt(0, side, bar).y === side.y && barEdge(0) === 'top' && barEdge(1) === 'bottom' && barEdge(0.6) === '', 'on an edge, they are on it whichever way the device is turned, and named so');
  // Let go at `y`, the finger or the Pencil moving at `v` points a second (down is more than 0).
  for (const v of [BAR_THROW, 800, 2000, 9000]) for (const y of [top, 300, low]) {
    check(barLand(y, v, bar, area) === low && barLand(y, -v, bar, area) === top, `thrown at ${v} from ${y}: all the way to the edge it was thrown at`);
  }
  check([0, 60, 200, BAR_THROW - 1].every(v => barLand(300, v, bar, area) === 300 && barLand(300, -v, bar, area) === 300) && barLand(9999, 0, bar, area) === low, 'let go slowly, or held still: they stay exactly where they were let go');
  // An edge takes hold of tools brought near it slowly (#reader-bar-edge), finger down or let go; a throw never feels it.
  for (const held of [(y: number, v: number) => barHeld(y, v, bar, area), (y: number) => barLand(y, 0, bar, area)]) {
    check(held(top + BAR_PULL, 0) === top && held(low - BAR_PULL, 0) === low && held(top + BAR_PULL + 1, 0) === top + BAR_PULL + 1 && held(low - BAR_PULL - 1, 0) === low - BAR_PULL - 1, 'near an edge the tools are on it, and a point further they are under the finger');
  }
  check([BAR_THROW, -BAR_THROW, Infinity].every(v => barHeld(top + 20, v, bar, area) === top + 20 && barHeld(low - 20, v, bar, area) === low - 20 && barHeld(9999, v, bar, area) === low), 'as fast as a throw, the tools stay under the finger to the very edge');
  { const near = top + 20, mid = BAR_THROW * 0.7; check(barHeld(near, mid, bar, area, top) === top && barHeld(near, mid, bar, area, near + 5) === near && barHeld(near, BAR_THROW * 0.4, bar, area, near + 5) === top, 'on an edge they stay on it, and pulled off it they are off: a hand that shakes near the speed of a throw moves them once'); }
  for (const [edge, way] of [[top, 1], [low, -1]] as const) {
    let at = edge; const seen = [89, 91, 90, 91, 89, 92, 98, 91, 103, 98, 91, 93, 90].map(d => { at = barHeld(edge + way * d, 0, bar, area, at); return at === edge; });
    check(barHeld(edge + way * (BAR_PULL + 1), 0, bar, area, edge) === edge && seen.join() === [...Array<boolean>(8).fill(true), ...Array<boolean>(4).fill(false), true].join(), `a finger that trembles on the line has the tools on the edge, then off it, never back and forth (${seen})`);
  }
  { const small = { ...area, h: bar.h + 100 }, { y } = small; check(barHeld(y + 30, 0, bar, small, y) === y && barHeld(y + 30, 0, bar, small, y + 40) === y + 30 && barHeld(y + 50, 0, bar, small, y) === y + 50, 'and on a small screen it holds a third of the way at most'); }
  { const small = { ...area, h: bar.h + 100 }; check(barHeld(small.y + 25, 0, bar, small) === small.y && barHeld(small.y + 50, 0, bar, small) === small.y + 50 && barHeld(small.y + 75, 0, bar, small) === small.y + 100, 'on a small screen each edge holds a quarter of the way, and the middle is free'); }
  check([top, low, top - 50, low + 50, top + BAR_PULL + 1, 300, top + BAR_LIFT, low - BAR_LIFT].every(y => !barLoose(y, bar, area)) && [top + 7, top + BAR_PULL, low - 7].every(y => barLoose(y, bar, area) && barLand(y, 0, bar, area, true) === y)
    && barLand(top + 30, BAR_THROW, bar, area, true) === low && barLand(low - 30, -BAR_THROW, bar, area, true) === top, 'picked up or caught beside an edge they stay where they are let go, and are thrown like any others');
  check(BAR_THROW >= 300 && BAR_THROW <= 1000, 'the line between the two lies between a slow push and a flick (Newzik: thrown at 1,440, not at 120)');
  const ev = (t: number, y: number) => ({ clientX: 0, clientY: y, timeStamp: t });
  const t1 = trail(); for (let t = 0; t <= 200; t += 10) t1.add(ev(t, t));
  check(Math.abs(t1.speed(200).y - 1000) < 1 && t1.speed(200 + TRAIL_MS + 1).y === 0 && trail().speed(5).y === 0, 'the speed is the last tenth of a second\'s; held still that long, it is none');
  const t2 = trail(); t2.add(ev(0, 0)); t2.add(ev(0, 5));
  check(Number.isFinite(t2.speed(0).y) && t2.speed(0).y < BAR_THROW, 'two samples at one time are not a throw');
  check(Math.round(barAt(barPlace(394, bar, area), area, bar).y) === 394 && barPlace(-9999, bar, area) === 0 && barPlace(9999, bar, area) === 1 && barPlace(5, { h: area.h }, area) === BAR_START, 'a place is held inside; with no room to move, where they start');
  // Kept on the device: one key, versioned; anything else, the docked places of version 1 included, is where they start.
  check([null, 'top', 3, { dock: 'top' }, { v: 1, dock: 'left' }, { v: 1, dock: null, fx: 0.2, fy: 0.2 }, { v: BAR_VERSION, fx: 0.5, fy: 0 }, { v: BAR_VERSION, at: NaN }, { v: BAR_VERSION, at: '0.5' }, { v: BAR_VERSION, at: Infinity }, { at: 0 }]
    .every(v => barPlaceOf(v) === BAR_START), 'anything this version did not write is where they start');
  check(barPlaceOf({ v: BAR_VERSION, at: -3 }) === 0 && barPlaceOf({ v: BAR_VERSION, at: 7 }) === 1 && [0, 0.3751, 1].every(at => barPlaceOf(JSON.parse(JSON.stringify(barKept(at)))) === at), 'what is kept reads back the same; off the page, at its edge');
  // Panels open on the roomier side, inside the area.
  const under = barRoom(top, bar, area), over = barRoom(low, bar, area);
  check(under.open === 'down' && under.y === top + 52 + BAR_GAP && under.y + under.h === area.y + area.h && under.w === area.w, 'tools at the top: panels open under them');
  check(over.open === 'up' && over.y === low - BAR_GAP && over.y - over.h === area.y && over.x === area.x + area.w / 2, 'tools at the bottom: panels open above them, from the middle of the area');
  check(barRoom(area.y, { h: area.h }, area).h === 0, 'a room is never less than nothing');
  // The slide itself, on a stand-in for an element: `calm` is reduced motion, where the sheet starts no transition.
  for (const calm of [false, true]) {
    const at = new Set<string>(), path: string[] = [];
    let run = 0;
    const el = {
      style: { get transform() { return path[path.length - 1] ?? ''; }, set transform(v: string) { if (at.has('data-glide') && !calm && v !== (path[path.length - 1] ?? '')) run = 1; path.push(v); } },
      getBoundingClientRect: () => { path.push(path[path.length - 1] ?? ''); return {}; }, getAnimations: () => (run ? [{ cancel: () => { run = 0; } }] : []),
      setAttribute: (k: string) => at.add(k), hasAttribute: (k: string) => at.has(k), removeAttribute: (k: string) => at.delete(k),
    } as unknown as HTMLElement;
    check(glide(el, 0, -300) === !calm && path[0] === 'translate(0px, -300px)' && el.style.transform === '' && at.has('data-glide') === !calm && run === (calm ? 0 : 1), calm ? 'reduced motion: at rest at once, and said so' : 'a slide starts where the tools were let go and goes home');
    stopGlide(el);
    check(!run && !at.size && el.style.transform === '', 'a slide that is stopped leaves nothing behind');
    el.style.transform = 'translateY(9px)'; stopGlide(el);
    check(el.style.transform === '', 'nor does a drag');
    check(!glide(el, 0, 0.4) && !at.size, 'already there: no slide');
  }
  // The slide (readerMotion.css) is the measured one: a spring with no bounce, 26.2 a second, from rest, over in 350 ms.
  const sheet = readFileSync(new URL('./readerMotion.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const curve = [...(/linear\(([^)]*)\)/.exec(sheet)?.[1] ?? '').matchAll(/([\d.]+)\s+([\d.]+)%/g)].map(m => [Number(m[1]), (Number(m[2]) / 100) * 0.35]);
  check(/\[data-glide\] \{\s*transition: transform 350ms cubic-bezier\(/.test(sheet) && curve.length === 15 && curve[0].join() === '0,0' && curve[14].join() === '1,0.35'
    && curve.every(([v, t], i) => (i === 0 || v > curve[i - 1][0]) && Math.abs(v - (1 - (1 + 26.2 * t) * Math.exp(-26.2 * t))) < 0.004), 'the slide is Newzik\'s as measured, never passes home, and is over in 350 ms');
  // The reader asks these, not copies of them, and its grip moves the tools and nothing else.
  const reader = readFileSync(new URL('./PartReader.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('./member.css', import.meta.url), 'utf8');
  const code = reader.slice(reader.indexOf('function placeTools('), reader.indexOf('/** Automatic turns: seconds a page')) + reader.slice(reader.indexOf('const barMoving ='), reader.indexOf('const gripKey ='))
    + reader.slice(reader.indexOf('const barOn ='), reader.indexOf('}, [barOn, barStill, barFollow]);'));
  const keys = reader.slice(reader.indexOf('const gripKey ='), reader.indexOf('const gripKey =') + 900);
  check(/barAt\(at, got\.area, got\.size\)/.test(code) && /putBar\(barPlace\(barLand\(d\.at, d\.trail\.speed\(e\.timeStamp\)\.y, d\.size, d\.area, d\.loose\), d\.size, d\.area\)\)/.test(code) && /barRoom\(p\.y, got\.size, got\.area\)/.test(code)
    && /barPlaceOf\(JSON\.parse\(localStorage\.getItem\(BAR_KEY\)/.test(reader) && /barKept\(at\)/.test(code), 'the reader places, throws and keeps the tools with barAt, barLand, barRoom, barPlaceOf and barKept');
  const gripDownSrc = reader.slice(reader.indexOf('const gripDown ='), reader.indexOf('const gripMove ='));
  check(/if \(grip\) e\.preventDefault\(\);/.test(gripDownSrc) && (gripDownSrc.match(/preventDefault/g) ?? []).length === 1, 'the grip never takes the focus from a pointer, so a pedal\'s arrows still turn the page; the buttons are left as they were');
  check(/ink = g\?\.kind === 'ink' && [^;]+\.hasPointerCapture\(g\.id\) \? g : null;/.test(gripDownSrc) && /if \(touch && \(\(ink && !ink\.touch\) \|\| \(held\?\.pen && held\.by\.hasPointerCapture\(held\.id\)\)\)\) \{ palms\.current\.add\(e\.pointerId\); return; \}\s*if \(e\.pointerType === 'pen'\) \{ freeGrip\(\); lastPen\.current = e\.timeStamp; \}/.test(gripDownSrc), 'a palm by the Pencil, in its line or while it rests on the bar, neither moves the tools nor presses anything on them (#reader-bar-grab)');
  check(/if \(held\?\.moved && barDrag\.current === held && held\.id !== e\.pointerId && held\.by\.hasPointerCapture\(held\.id\)\) \{ palms\.current\.add\(e\.pointerId\); return; \}\s*if \(ink \|\| e\.button !== 0 \|\| !el\) return;\s*\/\/[^\n]*\s*\/\/[^\n]*\s*if \(touch && e\.timeStamp - lastPen\.current < PALM_MS\) \{ if \(Math\.abs\(new DOMMatrix\(getComputedStyle\(el\)\.transform\)\.f\) > BAR_LIFT\) palms\.current\.add\(e\.pointerId\); return; \}/.test(gripDownSrc)
    && /for \(const id of touches\.current\) if \(id !== d\.id\) palms\.current\.add\(id\);[^\n]*\s*restHands\(\);/.test(code) && /if \(mine && \(!barDrag\.current \|\| barHands\.current\.get\(barDrag\.current\.id\)\)\) barDrag\.current = mine;/.test(code) && /try \{ by\.setPointerCapture\(e\.pointerId\); \} catch/.test(gripDownSrc),
    'one pointer moves the tools, and is held: of those at rest, the one that moves; another then moves and presses nothing, and a drag whose pointer is no longer held, or the Pencil ended, is over; just after the Pencil a touch moves nothing, and its tap is the button\'s unless the tools still slide');
  check(/onClick=\{e => \{ if \(!barDrag\.current\) openSheet\('bar', e\.currentTarget\); \}\}/.test(reader), 'a click while the tools are moving opens no menu');
  check(/if \(far < \(d\.button \? MOVED_PX : BAR_LIFT\) \|\| \(d\.rolls && Math\.abs\(e\.clientX - d\.sx\) > far\)\) return;\s*gripLift\(d, el\);/.test(code) && /rolls: !!t\.closest\('\[data-more\]'\)/.test(code)
    && /ignore: e => penPalm\(e\) \|\| !!barDrag\.current\?\.moved,/.test(reader) && /if \(!e\.buttons\) barDrag\.current = null;\s*if \(!e\.buttons \|\| d\.by\.hasAttribute\('data-held'\)\) return;/.test(code), 'a press on a button is the button\'s until it has gone MOVED_PX up or down; sideways is the row\'s where the row scrolls, and a pen held is moved along the row');
  check(/swallow\.current = true; \/\/ the click it ends in presses nothing/.test(code) && /if \(swallow\.current && e\.detail && e\.nativeEvent\.isTrusted\) \{ swallow\.current = false; e\.stopPropagation\(\); e\.preventDefault\(\); \}/.test(reader), 'a press that moved the tools presses nothing');
  check((code.match(/if \(e\.pointerType === 'pen'\) (?:\{ freeGrip\(\); )?lastPen\.current = e\.timeStamp;/g) ?? []).length === 3, 'a pen on the bar counts as the Pencil for the palm rule');
  check(/if \(onTools && !pen && \(onTools\.moved \|\| e\.timeStamp - onTools\.t0 < PALM_MS \|\| \(\(onTools\.pen \|\| onTools\.by\.matches\('\.dir-part-reader-grip'\)\) && onTools\.by\.hasPointerCapture\(onTools\.id\)\)\)\) return;\s*if \(pen\) freeGrip\(\); else \{ barDrag\.current = null; restHands\(\); \}/.test(reader) && /const freeGrip = \(\) => \{\s*for \(const id of barHands\.current\.keys\(\)\) palms\.current\.add\(id\);\s*barHands\.current\.clear\(\);\s*const grip = barDrag\.current;\s*if \(!grip\) return;\s*barDrag\.current = null;\s*if \(grip\.moved\) putBar\(barPlace\(grip\.at, grip\.size, grip\.area\)\);\s*\};/.test(reader), 'while the tools move, another touch on the page draws, turns and moves nothing, but the Pencil writes, the tools stay where they were and the hand on them presses nothing; a hand that only rests on the bar stops no finger on the page');
  check(/const barPick = \(e: React\.MouseEvent, at: number\) => \{ putBar\(at\); if \(e\.detail === 0\) closeSheet\(\); else setSheet\(null\); \};/.test(reader)
    && (reader.match(/onClick=\{e => barPick\(e, /g) ?? []).length === 2 && !/putBar\([^)]*\); closeSheet\(\);/.test(reader),
    'a choice tapped in the grip\'s menu leaves the focus off the grip (a pedal turns the page); from a keyboard it goes back to the grip');
  check(/screen\.orientation\?\.addEventListener\('change', again\)/.test(reader) && /screen\.orientation\?\.removeEventListener\('change', again\)/.test(reader), 'turned half round (same size, notch moved), the tools are placed again');
  check(/barDrag\.current = null;\s*barHands\.current = new Map\(\);\s*barStill\(\);\s*\};\s*\}, \[barOn, barStill, barFollow\]\);/.test(reader), 'tools gone mid-drag or mid-slide (Done, concert mode) leave neither behind');
  check(/const slid = el\.hasAttribute\('data-glide'\), oy = el\.getBoundingClientRect\(\)\.top;\s*barStill\(\);/.test(gripDownSrc) && /const caught = slid && \(!button \|\| Math\.abs\(oy - got\.home\) > BAR_LIFT\)/.test(gripDownSrc), 'caught mid-slide, the tools stop where they are on screen, and that press presses nothing; home but for a hair, a button is pressed');
  check(/if \(barDrag\.current\) return;/.test(keys) && /const putBar = \(at: number\) => \{\s*barStill\(\);\s*barDrag\.current = null;\s*restHands\(\);/.test(code) && /if \(!barDrag\.current\) barStill\(\);/.test(code), 'an arrow key and a turned device end the slide first');
  check(/if \(barDrag\.current && got\) \{ Object\.assign\(barDrag\.current, got\); if \(barDrag\.current\.moved\) barFollow\(0\); \}/.test(code), 'a device turned under the finger: the tools stay on the page, in the room there is now');
  check(/barDrag\.current = null; restHands\(\); \}\s*\/\/[^\n]*\n\s*if \(!pen && barRef\.current\?\.hasAttribute\('data-glide'\)\) \{ hushed\.current = true; return; \}/.test(reader), 'a finger that reaches for the sliding tools and misses leaves no mark; the Pencil still writes');
  check(/const barStill = useCallback\(\(\) => \{ stopGlide\(barRef\.current\); barMoving\(false\); \}, \[barMoving\]\);/.test(reader) && /if \(el && rest && glide\(el, 0, d\.at - rest\.home\)\) barMoving\(true\);/.test(code)
    && css.includes('.dir-part-reader-kit[data-bar-moving] > :is(.dir-part-reader-tray, .dir-part-reader-sheet) { visibility: hidden; }'), 'panels are out of sight while the tools move, and only then');
  check(/d\.y = e\.clientY;\s*d\.trail\.add\(e\);/.test(code) && /if \(caught\) \{ gripLift\(d, el\); barFollow\(Infinity\); \}/.test(code) && /barFollow\(d\.trail\.speed\(e\.timeStamp\)\.y\);/.test(code) && /const y = d\.oy \+ d\.y - d\.sy;\s*d\.loose &&= barLoose\(y, d\.size, d\.area\);\s*d\.at = barHeld\(y, d\.loose \? Infinity : speed, d\.size, d\.area, d\.at\);/.test(code) && /loose: barLoose\(oy, got\.size, got\.area\), moved: false/.test(gripDownSrc), 'every move is heard by the throw, and tools caught mid-slide are held where they were caught');
  const short = css.slice(css.indexOf('@media (max-height: 500px) {\n  .dir-part-reader-kit[data-bar-open] > .dir-part-reader-tray'));
  check(css.includes('@media (max-height: 500px) {\n  .dir-part-reader-kit[data-bar-open] > .dir-part-reader-tray') && /^[^@]*?\.dir-part-reader\[data-draw\] \.dir-part-reader-hint \{ display: none; \}\n\s*\.dir-part-reader-kit\[data-bar-open\] > \.dir-part-reader-sheet \{ inset: auto auto calc\(6px \+ env\(safe-area-inset-bottom\)\) 50%; transform: translateX\(-50%\); max-height: 80vh; \}/.test(short.slice(1)), 'a phone on its side: Color has most of the screen, and the help does not take the page');
  check(/translateY\(\$\{d\.at - d\.home\}px\)/.test(code) && /glide\(el, 0, d\.at - rest\.home\)/.test(code) && !/translateX|translate\(/.test(code), 'the tools go up and down only');
  check(/barNow\.current = at;\s*setBar\(at\);[\s\S]{0,600}?return placeTools\(barRef\.current, kitRef\.current, at\);/.test(reader), 'the tools are placed the moment they are put, even when nothing renders');
  check(/!inside\(barRef\.current\?\.getBoundingClientRect\(\)\) \? onPage\(e\)/.test(reader), 'a stamp let go on the tools is not put under them');
  check(/Math\.max\(area\.w, BAR_MIN\)/.test(reader) && /Math\.max\(area\.h, BAR_MIN\)/.test(reader), 'the tools never shrink below one button, so the grip stays on screen');
  check(/\.dir-part-reader-tools \{ position: fixed; z-index: 1;/.test(css) && /\.dir-part-reader-changes-at \{[^}]*z-index: 2;/.test(css), 'the tools lie under the panels that hang from the top (File, Changes)');
  check(/\.dir-part-reader-arrow \{\s*position: absolute; top: 50%; z-index: 1;/.test(css) && reader.indexOf('className="dir-part-reader-arrow') < reader.indexOf('className="dir-part-reader-tools" role="toolbar"'), 'the tools lie over the page arrows (same layer, later in the reader), so an arrow never covers their grip');
  check(/\.dir-part-reader-kit \{ display: contents;/.test(css) && /\{draw && !concert \? \(\s*<div key="kit" ref=\{kitRef\} className="dir-part-reader-kit">/.test(reader) && !/data-dock/.test(reader + css), 'while marking there is no strip under the page: the kit takes the foot\'s place and has no box, and the tools always float');
  const shortTray = css.search(/@media \(max-height: 500px\) \{\s*\.dir-part-reader-kit\[data-bar-open\] > \.dir-part-reader-tray \{ inset: auto auto calc\(6px \+ env\(safe-area-inset-bottom\)\) 50%; transform: translateX\(-50%\); max-width: none; max-height: none; overflow: visible; \}/);
  check(/\.dir-part-reader-kit\[data-bar-open\] > \.dir-part-reader-tray \{[^}]*overflow-y: auto;/.test(css) && shortTray > css.indexOf('.dir-part-reader-kit[data-bar-open="down"]'),
    'a tray scrolls when its room is short, and on a short screen opens whole at the bottom of the screen');
  check(/className="dir-part-reader-tools" role="toolbar"[^\n]*\n\s*onPointerDown=\{gripDown\} onPointerMove=\{gripMove\} onPointerUp=\{gripUp\} onPointerCancel=\{gripUp\} onLostPointerCapture=\{gripUp\}/.test(reader)
    && /if \(e\.type === 'lostpointercapture' && d\.by\.hasPointerCapture\(e\.pointerId\)\) return;/.test(code) && /if \(!d \|\| !el \|\| d\.id !== e\.pointerId\) return;/.test(code) && /if \(!d \|\| d\.id !== e\.pointerId\) return;/.test(code), 'the whole bar is the handle; a lift, a cancel and a lost hold all let go, and only for the pointer that began it');
  check(/el\.addEventListener\('touchmove', still, \{ passive: false \}\);/.test(reader) && /const still = \(e: TouchEvent\) => \{ if \(barDrag\.current\?\.moved && e\.cancelable\) e\.preventDefault\(\); \};/.test(reader), 'once the tools move, the row under the finger does not scroll');
  check(/\.dir-part-reader-tools \{ cursor: grab; \}/.test(css) && /\.dir-part-reader-nav::after, [^{]*\.dir-part-reader-out::before \{ content: ''; flex: 1 1 0;/.test(css), 'the bar shows that it can be taken hold of, in the room that is left over and no more');
  const kit = reader.indexOf('<div key="kit" ref={kitRef} className="dir-part-reader-kit">'), grip = reader.indexOf('className="dir-part-reader-grip"');
  check(kit > reader.indexOf('className="dir-part-reader-stage"') && grip > kit && reader.indexOf('<div key="foot" className="dir-part-reader-foot" ref={measureFoot}>') > grip, 'the grip is in the kit, never on the page that draws and turns');
  check(/e\.preventDefault\(\);\s*e\.stopPropagation\(\);/.test(keys) && /BAR_STEP \* \(e\.shiftKey \? 4 : 1\)/.test(keys) && /\{ ArrowUp: -1, ArrowDown: 1 \}/.test(keys), 'the up and down keys on the grip move the tools, never the page');
  check(/else \(\(sheet && toolsBtn\.current\) \|\| opener\)\?\.focus\(/.test(reader), 'Escape takes the focus back to the button that opened the panel (the grip, for its menu)');
  check(/<button type="button" className="dir-part-reader-grip" aria-expanded=\{sheet === 'bar'\} aria-label="Move the marking tools"/.test(reader)
    && ['Top', 'Bottom'].every(w => new RegExp(`word="${w}" tip="[^"]+" on=\\{[^}]*\\} onClick=\\{e => barPick`).test(reader)), 'the grip is a button with a name, and its menu puts the tools on each edge');
  check(!/setTimeout|setInterval|requestAnimationFrame|\.animate\(/.test(code + keys) && /onTransitionEnd=\{e => \{ if \(e\.target === e\.currentTarget && !barDrag\.current\) barStill\(\); \}\}/.test(reader), 'the slide is the sheet\'s own, played by the browser, and its end is heard: no timer and no frame loop here');
  const rules = css.split('\n').filter(l => /dir-part-reader-tools|data-bar-|dir-part-reader-grip|dir-part-reader-safe/.test(l)).join('\n');
  check(rules.length > 0 && !/transition|animation/.test(rules), 'the sheet moves nothing: dragged, the tools are where the pointer is');
  check(/env\(safe-area-inset-top, 0px\) env\(safe-area-inset-right, 0px\) env\(safe-area-inset-bottom, 0px\) env\(safe-area-inset-left, 0px\)/.test(css), 'the safe area is measured from the notch and the home bar');
}

// ── Pictures: page snippets and inserted pictures (#reader-pictures) ──
{
  const id = 'Ab3'.padEnd(20, 'x');
  const pic = makePicture(id, 100, 200, 300, 260, 5) as Stroke;
  check(!!pic && pic.tool === 'im' && pic.i === id && pic.w === 1 && same(decodePts(pic.pts), [100, 200, 300, 260]) && isStroke(pic),
    'a picture is a mark like any other: the id of its image and the box it is drawn in, top left then bottom right');
  check(makePicture('short', 0, 0, 50, 50, 1) === null && makePicture('a/b'.padEnd(20, 'x'), 0, 0, 50, 50, 1) === null && makePicture(id, 0, 0, MIN_PICTURE - 1, 50, 1) === null,
    'no picture with an id that is not 20 letters and digits, or with no size to see');
  check(!isStroke({ ...pic, i: 'x' }) && !isStroke({ ...pic, i: undefined }) && !isStroke({ ...pic, pts: encodePts([300, 260, 100, 200]) }) && !isStroke({ ...pic, pts: encodePts([1, 2, 3, 4, 5, 6]) }),
    'a picture with no id, a box turned round or more than two corners is not a mark (an older or broken one is left out, never drawn)');
  check(IMAGE_ID.test(id) && !IMAGE_ID.test(`${id}x`) && markImagePath('p1', id) === `members/markImages/p1/${id}`, 'the image lives under its owner: members/markImages/<owner>/<id>');
  check(MAX_PICTURE_BYTES === 2 * 1024 * 1024 && PICTURE_EDGE === 1600, 'a picture is made at most 1600 pixels on its long side, and kept under 2 MB');
  check(onPaper(pic) && onPaper({ tool: 'wo' }) && !onPaper({ tool: 'pen' }) && !onPaper({ tool: 'tx' }), 'a picture lies on the paper with white-out, under the ink, so it can be written on');
  check(!cutsPart(pic), 'a picture never cuts a stroke in two (the eraser takes it whole)');
  check(hitsStroke(pic, 200, 230, 0) && hitsStroke(pic, 120, 255, 0) && hitsStroke(pic, 290, 205, 0) && hitsStroke(pic, 99, 199, 2) && !hitsStroke(pic, 50, 230, 2) && !hitsStroke(pic, 200, 270, 2), 'the eraser and Select take a picture anywhere inside its box');
  check(same(markBox(pic), { x0: 100, y0: 200, x1: 300, y1: 260 }), 'what a picture covers is its box');
  // The eraser takes a picture only by its edge, so ink written on a snippet is rubbed out without it.
  check(!rubsOut(pic, 200, 230, 4) && !rubsOut(pic, 120, 255, 2) && rubsOut(pic, 100.5, 230, 4) && rubsOut(pic, 200, 262, 4) && rubsOut(pic, 97, 230, 4) && !rubsOut(pic, 50, 230, 4),
    'the eraser takes a picture by its edge, never from the middle of it');
  check(!rubsOut(pic, 103, 230, 4) && !rubsOut(pic, 200, 257, 4), 'just inside the edge (a fingering by the staff) the eraser takes ink, not the picture');
  const line = makeStroke('pen', 'k', [0, 0, 100, 100], 1);
  check(rubsOut(line, 50, 50, 2) === hitsStroke(line, 50, 50, 2) && rubsOut(line, 90, 10, 2) === hitsStroke(line, 90, 10, 2), 'anything else is rubbed out as before');
  // A loop inside it or over a corner takes it; one beside it does not.
  check(same(lassoed([['p', pic]], [190, 220, 210, 220, 210, 240, 190, 240]), ['p']) && same(lassoed([['p', pic]], [95, 195, 110, 195, 110, 210, 95, 210]), ['p'])
    && same(lassoed([['p', pic]], [80, 180, 95, 180, 95, 195, 80, 195]), []), 'a lasso takes a picture by any part of it');
  const big = moved(pic, 10, 20, 2, 100, 200);
  check(same(decodePts(big.pts), [120, 240, 520, 360]) && big.w === 1, 'a moved and resized picture keeps its shape, and its width stays 1');
  check(same(decodePts(moved(pic, -150, -230).pts), [0, 0, 200, 60]) && same(decodePts(moved(pic, 0, 0, 3, 300, 260).pts), [0, 80, 600, 260]),
    'a picture moved or sized past the top or left edge comes back whole, never squashed');
  // Turned (#reader-twist): `r` says how it lies, and its points are two opposite corners as drawn.
  const tilt = { ...pic, pts: encodePts([230, 130, 170, 330]), r: 90 }, near = (x: readonly number[], y: readonly number[]) => x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) < 0.11), bx = markBox(tilt);
  check(near([bx.x0, bx.y0, bx.x1, bx.y1], [170, 130, 230, 330]) && near(reaches(tilt), [230, 130, 230, 330, 170, 330, 170, 130]), 'a picture on its side covers what it covers on its side');
  check(same(lassoed([['p', tilt]], [195, 320, 205, 320, 205, 340, 195, 340]), ['p']) && same(lassoed([['p', tilt]], [110, 220, 130, 220, 130, 240, 110, 240]), []), 'a lasso takes a turned picture where it lies');
  check(hitsStroke(tilt, 200, 320, 0) && !hitsStroke(tilt, 120, 230, 2) && rubsOut(tilt, 200, 331, 4) && !rubsOut(tilt, 200, 300, 4), 'a turned picture is found, and rubbed out by its edge, where it lies');
  const spun = moved(pic, 0, 0, 1, 200, 230, 90), back = moved(tilt, 0, 0, 1, 200, 230, -90);
  check(spun.r === 90 && near(decodePts(spun.pts), decodePts(tilt.pts)) && near(decodePts(back.pts), decodePts(pic.pts)) && back.r === null && moved(tilt, 5, 5).r === undefined && moved(tilt, 0, 0, 2, 0, 0).r === undefined, 'turned about its own middle only the angle changes; turned back the field goes; a move or a size leaves it');
  check(near(upright(decodePts(moved(pic, 0, 0, 1, 200, 430, 180).pts), -180), [100, 600, 300, 660]), 'turned about another point its middle goes round, its box keeps its shape');
  const edge = { ...tilt, ...moved(tilt, -170, 0) } as Stroke, eb = markBox(edge), over = markBox({ ...tilt, pts: moved(tilt, -400, -400).pts });
  check(near([eb.x0, eb.y0, eb.x1, eb.y1], [0, 130, 60, 330]) && near([over.x0, over.y0, over.x1, over.y1], [0, 0, 60, 200]) && isStroke(edge), 'a wide picture on its side reaches the left edge (its upright box would be off the page), and never goes past it');
  let small: Stroke = { ...pic, r: 30, ...moved(pic, 0, 0, 1, 200, 230, 30) } as Stroke;
  for (let i = 0; i < 8; i++) small = { ...small, pts: moved(small, 0, 0, 0.2, 200, 230).pts };
  const sm = upright(decodePts(small.pts), 30);
  check(isStroke(small) && sm[3] - sm[1] > 3.5 && sm[2] - sm[0] > 12, 'made smaller again and again it is still a picture');
  {
    // Two devices on one picture: what one writes is a whole pair, so an undo or a late move never mixes the two.
    const put = (on: Stroke, v: Partial<Stroke> & { r?: number | null }) => ({ ...v, ...pairOf(on, v) }), back = (on: Stroke) => ({ pts: on.pts, r: on.r ?? null });
    const turn = moved(pic, 0, 0, 1, 200, 230, 5), slid = put(pic, { pts: moved(pic, 30, 0).pts });
    const read = (...w: object[]) => { let m: Record<string, unknown> = { p: pic }; for (const x of w) m = applyPatch(m, { p: x } as StrokePatch); return liveStrokes(m)[0]?.[1]; };
    const size = (q?: Stroke) => { const [a, b, c, d] = q ? upright(decodePts(q.pts), q.r) : [0, 0, 0, 0]; return [c - a, d - b]; };
    const ab = read(slid, turn, back(pic)), t90 = { ...pic, ...moved(pic, 0, 0, 1, 200, 230, 90) } as Stroke;
    const gone = read({ pts: t90.pts, r: 90 }, put(t90, { pts: moved(t90, 20, 0).pts }), back(pic), back(t90));
    check(near(size(ab), [200, 60]) && near(size(gone), [200, 60]) && gone?.r === 90 && !('r' in pairOf(line, {})), `two devices that move, turn and undo leave it its own shape (${size(ab)}, ${size(gone)})`);
  }
  check(isStroke({ ...pic, r: 90 }) && isStroke({ ...tilt, r: 20 }), 'points and turn from two devices that do not fit are still a picture');
  check(keptTurn(370) === 10 && keptTurn(190) === -170 && keptTurn(-181) === 179 && keptTurn(0.04) === undefined && keptTurn(360) === undefined && keptTurn(12.34) === 12.3, 'an angle is kept to a tenth, the short way round, and none at all when upright');
  check(isStroke(tilt) && !isStroke({ ...pic, r: '90' }) && !isStroke({ ...pic, r: NaN }) && pasted(tilt, 1, 1, 9).r === 90, 'an angle is a number; a copy keeps it');
  const word = makeText('Solo', 'k', 100, 100, 1, 10) as Stroke, dot = makeStamp('f', 'k', 200, 100, 1, 20), ln = makeStroke('pen', 'k', [100, 100, 200, 100], 1);
  check(near(decodePts(moved(ln, 0, 0, 1, 100, 100, 90).pts), [100, 100, 100, 200]) && near(decodePts(moved(dot, 0, 0, 1, 100, 100, 90).pts), [100, 200]) && near(decodePts(moved(word, 0, 0, 1, 111, 100, 180).pts), [100, 100]) && !('r' in moved(dot, 0, 0, 1, 100, 100, 90)),
    'a line turns by its points; a stamp and words go round and stay upright, with nothing new kept');
  const copy = pasted({ ...pic, x: 9 }, 5, 5, 7);
  check(copy.i === id && copy.x === undefined && isStroke(copy), 'a pasted picture shows the same image, and is never a tombstone');
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => (k in o ? o[k] : (...a: unknown[]) => { calls.push(`${k}(${a.length})`); }),
    set: (o, k: string, v) => { o[k] = v; return true; },
  }) as unknown as Parameters<typeof drawStroke>[0];
  drawStroke(ctx, { tool: 'im', color: 'k', w: 1 }, decodePts(pic.pts));
  check(calls[0] === 'beginPath(0)' && calls.at(-1) === 'stroke(0)' && !calls.some(c => c.startsWith('drawImage')),
    'with no image to hand, a picture draws a grey frame where it is (the reader draws the image itself)');
}

// ── A stamp and words on a page turned on its side (#reader-rearrange) ──
{
  const near = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.15);
  const flat = makeText('Solo\nsul G', 'k', 300, 400, 1, 10) as Stroke, word = { ...flat, r: -90 }, b = markBox(flat), t = markBox(word), w = b.x1 - b.x0, h = b.y1 - b.y0;
  // Turned left about its point, it runs up the page from there, and its second line is to the right.
  check(near([t.x0, t.y0, t.x1, t.y1], [294, 400 - w, 294 + h, 400]), 'turned words cover what they are drawn on');
  check(hitsStroke(word, 300, 400 - w + 2, 0) && !hitsStroke(word, 300 + w - 2, 400, 0) && hitsStroke(flat, 300 + w - 2, 400, 0), 'and are found there, not where they would lie upright');
  const clef = { ...makeStamp('gclef', 'k', 300, 400, 1, 20), r: 90 } as Stroke, sb = stampBox('gclef', 20)!;
  check(sb.h > sb.w * 2 && hitsStroke(clef, 300 + sb.h / 2 - 1, 400, 0) && !hitsStroke(clef, 300, 400 + sb.h / 2 - 1, 0), 'so is a stamp');
  check(isStroke(word) && isStroke(clef) && pasted(word, 1, 1, 9).r === -90 && near(decodePts(moved(word, 0, 0, 1, (t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2, 180).pts), [300, 400]), 'a copy keeps the turn, and words go round by their own middle');
  const calls: string[] = [], ctx = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => (k in o ? o[k] : (...a: unknown[]) => { calls.push(`${k}(${a.filter(v => typeof v === 'number').map(v => Math.round((v as number) * 100) / 100)})`); }),
    set: (o, k: string, v) => { o[k] = v; return true; },
  }) as unknown as Parameters<typeof drawStroke>[0];
  drawStroke(ctx, word, [300, 400]);
  check(calls.slice(0, 4).join() === 'save(),translate(300,400),rotate(-1.57),fillText(0,0)' && calls.at(-1) === 'restore()', `turned about its point, and the canvas is put back (${calls.join(' ')})`);
}

console.log(failures ? `markings selfcheck: ${failures} failed` : 'markings selfcheck: ok');
process.exit(failures ? 1 : 0);
