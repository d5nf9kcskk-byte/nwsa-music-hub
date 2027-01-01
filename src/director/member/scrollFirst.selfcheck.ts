/** Scroll first, then turn (#reader-scroll-first): what each press does, quick ones too. Run with node --experimental-strip-types. */
import assert from 'node:assert/strict';
import { GLIDE_MS, SLOW_MS, markAt, scrollFirst } from './scrollFirst.ts';

// A page with less than a screen more: one press goes to the end, the next turns. However quick.
const page = { max: 500, seen: 900 };
for (const gap of [40, 150, GLIDE_MS + 50]) {
  const s = scrollFirst();
  assert.equal(s.press(1, { ...page, top: 0 }), 500);
  s.at(1000);
  const now = s.at(1000 + gap) ?? 500;
  assert.equal(s.press(1, { ...page, top: now }), null, `the second press, ${gap} ms after the first, turns`);
  // With nowhere to turn to, the page still gets to its foot; the turn itself stops it.
  if (gap < GLIDE_MS) assert.equal(s.at(1000 + GLIDE_MS), 500, 'the glide goes on until the page has turned');
  s.stop();
  assert.equal(s.at(1000 + gap + 1), null, 'and nothing glides on the new page');
}
// Three screens: three quick presses, then the turn. None is lost, and none turns early.
{
  const s = scrollFirst(), where = { max: 2000, seen: 1000 };
  let top = 0;
  const at = [850, 1700, 2000, null].map((to, i) => { const t = i * 60; top = s.at(t) ?? top; const r = s.press(1, { ...where, top }); assert.equal(r, to); return r; });
  assert.equal(at.length, 4);
}
// Back at once, half way down: it counts from where it was going, so it comes home.
{
  const s = scrollFirst();
  s.press(1, { max: 2000, seen: 1000, top: 100 });
  s.at(0);
  const top = s.at(100)!;
  assert.ok(top > 100 && top < 950);
  assert.equal(s.press(-1, { max: 2000, seen: 1000, top }), 100);
  assert.equal(s.press(-1, { max: 2000, seen: 1000, top: s.at(200)! }), 0);
  assert.equal(s.press(-1, { max: 2000, seen: 1000, top: 0 }), null, 'at the top, back turns');
}
// The glide: from where it stood to the end, never past it, never backwards, and it says its end once.
{
  const s = scrollFirst();
  s.press(1, { max: 500, seen: 900, top: 20 });
  let was = 20; // it begins as its first frame is asked for, so a slow first frame skips nothing
  for (let t = 0; t < GLIDE_MS; t += 16) { const y = s.at(t)!; assert.ok(y >= was && y <= 500); was = y; }
  assert.equal(s.at(GLIDE_MS + 5), 500);
  assert.equal(s.at(GLIDE_MS + 21), null);
}
// Slow scroll: the same way, in its own time.
{
  const s = scrollFirst();
  s.press(1, { max: 500, seen: 900, top: 0 }, SLOW_MS);
  s.at(0);
  assert.ok(s.at(GLIDE_MS)! < 400, 'still on its way when the quick one has landed');
  assert.equal(s.at(SLOW_MS + 5), 500);
}
// A hand on the page stops it there, and the next press counts from there.
{
  const s = scrollFirst();
  s.press(1, { max: 2000, seen: 1000, top: 0 });
  assert.equal(s.left(1, { max: 2000, top: 0 }), 1150, 'what is left is counted from where it is going');
  assert.equal(s.stop(), true);
  assert.equal(s.stop(), false);
  assert.equal(s.at(50), null);
  assert.equal(s.press(1, { max: 2000, seen: 1000, top: 300 }), 1150);
}
// A page that only just does not fit, and a screen with almost nothing in sight (a card over it).
assert.equal(scrollFirst().press(1, { max: 1, seen: 900, top: 0 }), null);
assert.equal(scrollFirst().press(1, { max: 900, seen: 10, top: 0 }), 40);

// A hair is never left over for a press of its own, and nothing unseen is jumped to take it along.
assert.equal(scrollFirst().press(1, { max: 711, seen: 834, top: 0 }), 711);
assert.equal(scrollFirst().press(-1, { max: 711, seen: 834, top: 711 }), 0);
assert.equal(scrollFirst().press(1, { max: 760, seen: 834, top: 0 }), 709);
assert.equal(scrollFirst().press(1, { max: 205, seen: 200, top: 0 }), 170);

// The mark is where what was in sight ended; on the page's own edge there is none.
assert.equal(markAt(1, { top: 50, bottom: 950 }, { top: 50, bottom: 1850 }), 0.5);
assert.equal(markAt(-1, { top: 50, bottom: 950 }, { top: -850, bottom: 950 }), 0.5);
assert.equal(markAt(-1, { top: 50, bottom: 950 }, { top: 50, bottom: 1850 }), null);
console.log('scrollFirst: ok');
