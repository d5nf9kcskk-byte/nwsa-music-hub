/** The page curl (#reader-curl): which turns curl, where the sheet lies, and that CSS alone moves it. Run with node --experimental-strip-types. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { curls, foldOf, inSight, QUICK_MS, type Rect } from './pageCurl.ts';

// A turn on its own curls. One soon after another shows at once, however many there are, and so does one that must be instant.
assert.equal(curls(1000, false), true);
assert.equal(curls(1000 + QUICK_MS - 1, false), false, 'a second press during the curl');
assert.equal(curls(1000 + 2 * QUICK_MS - 2, false), false, 'leafing through: the third counts from the second');
assert.equal(curls(5000, false), true);
assert.equal(curls(9000, true), false, 'the metronome runs');
assert.equal(curls(9000 + 1, false), false, 'an instant turn counts as a turn');

// It lies over what is in sight, and for a half turn its own side of the line.
const area: Rect = { x: 0, y: 0, w: 800, h: 1000 }, page: Rect = { x: 50, y: -200, w: 700, h: 1500 };
assert.deepEqual(inSight(page, area), { x: 50, y: 0, w: 700, h: 1000 });
assert.deepEqual(inSight(page, area, [0, 0.4]), { x: 50, y: 0, w: 700, h: 400 });
assert.deepEqual(inSight(page, area, [0.4, 1]), { x: 50, y: 400, w: 700, h: 600 });
assert.equal(inSight({ ...page, y: 1200 }, area), null);

// The back of the page covers the sheet from top to bottom as it leans, and starts and ends out of sight with its shadow.
for (const [w, h] of [[834, 1112], [375, 500], [1194, 700], [700, 90]]) {
  const f = foldOf(w, h), t = (7 * Math.PI) / 180;
  for (const [at, out] of [[f.left, (x: number) => x < 0], [f.right, (x: number) => x > w]] as const)
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) assert.ok(out(at + f.wide / 2 + (sx * f.wide * Math.cos(t) - sy * f.tall * Math.sin(t)) / 2), `a corner of ${w} by ${h} is in sight at rest`);
  for (const [sx, sy] of [[-1, 1], [1, 1]]) assert.ok(h / 2 + (sx * f.wide * Math.sin(t) + sy * f.tall * Math.cos(t)) / 2 >= h - 1e-6, `the back of ${w} by ${h} is too short`);
}

// Nothing is drawn or timed per frame, and a browser that runs no transition shows the new page.
const src = readFileSync(new URL('./pageCurl.ts', import.meta.url), 'utf8'), css = readFileSync(new URL('./pageCurl.css', import.meta.url), 'utf8');
assert.ok(!/requestAnimationFrame|\.animate\(|setInterval/.test(src));
assert.deepEqual(css.match(/(?:transition|animation)[\w-]*:[^;]*/g), ['transition: translate 160ms linear']);
// What the iPad Simulator showed (pageCurl.ts): it carries no picture of a page, and it is one layer.
assert.ok(!/canvas|drawImage|getContext|cloneNode/i.test(src), 'the curl has no picture of a page');
assert.equal(css.match(/will-change: translate/g)?.length, 1);
assert.match(css, /translate: var\(--to\) 0;/);
assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.dir-part-reader-curl \{ display: none; \} \}/);
assert.match(css, /\.dir-part-reader-curl \{[^}]*pointer-events: none;/);
// A turn is instant where nothing moves; Crop and the Jump screens find a still page.
const reader = readFileSync(new URL('./PartReader.tsx', import.meta.url), 'utf8');
assert.match(reader, /const turnCurls = useEffectEvent\(\(\) => curls\(performance\.now\(\), !moves\(\) \|\| metroOn \|\| auto\)\);/);
assert.match(reader, /const stillPage = \(\) => \{ turning\.current = false; endCurl\(\); scroller\.stop\(\); \};/);
assert.equal(reader.match(/stillPage\(\); set(?:Cropping|Placing|Arranging)\(/g)?.length, 3);
// Every way to another page is a turn and says so: `turnTo` holds the one `setPage`, beside the two that keep the page on screen: as their own order of the pages comes (#reader-rearrange), and in an opening file's range.
assert.equal(reader.match(/\bsetPage\(/g)?.length, 3);
assert.match(reader, /turning\.current = true;\s*letSettle\(\);\s*setPage\(to\);/);
assert.equal(reader.match(/turning\.current = true;/g)?.length, 4);
console.log('pageCurl: ok');
