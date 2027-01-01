/**
 * The reader's page turns on their own (#reader-half-split, #reader-scroll-first): the reader's own files on drawn
 * pages, with its layers (the page, and the marks that multiply over it). In no build: `scripts/reader-turns.browser-check.mjs`
 * serves it, for its own checks and, with --serve, for an iPad.
 *
 *   ?tall=1.5    a page that much taller than the screen
 *   ?half=1      half-page turns on
 *   ?still=1     nothing glides, as with less motion
 */
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as PointerEventOf } from 'react';
import { createRoot } from 'react-dom/client';
import { readSplits, splitAt, splitOn, withSplit, type Split } from '../../src/director/member/halfSplit';
import { markAt, scrollFirst } from '../../src/director/member/scrollFirst';
import ScrollMark from '../../src/director/member/ScrollMark';
import SplitLine, { type SplitGrip } from '../../src/director/member/SplitLine';

const q = new URLSearchParams(location.search), PAGES = 12, TALL = 792;
const dpr = Math.min(devicePixelRatio, 3);

/** A page of made-up music, and somebody's marks on it. */
const made = new Map<string, [HTMLCanvasElement, HTMLCanvasElement]>();
function drawn(n: number, w: number, h: number) {
  const key = `${n} ${w} ${h}`;
  if (made.has(key)) return made.get(key)!;
  const [page, ink] = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.getContext('2d')!.scale(dpr, dpr); return c; });
  const x = page.getContext('2d')!, k = h / 1100;
  x.fillStyle = 'white'; x.fillRect(0, 0, w, h); x.fillStyle = '#111';
  x.font = `bold ${40 * k}px serif`; x.fillText(`Page ${n}`, w / 2 - 50 * k, 55 * k);
  for (let s = 0; s < 11; s++) {
    const top = (90 + s * 90) * k;
    for (let l = 0; l < 5; l++) x.fillRect(30 * k, top + l * 8 * k, w - 60 * k, 1);
    for (let i = 0; i < 28; i++) { const gx = (40 + ((i * 7919 * n + s * 131) % 997) / 997 * (w / k - 80)) * k, gy = top + ((i * 31 * n) % 36) * k; x.beginPath(); x.ellipse(gx, gy, 5 * k, 4 * k, -0.3, 0, 7); x.fill(); x.fillRect(gx + 4 * k, gy - 28 * k, 1.3, 28 * k); }
  }
  const m = ink.getContext('2d')!;
  m.strokeStyle = '#dc2626'; m.lineWidth = 3; m.beginPath(); m.ellipse(w * (0.2 + 0.05 * n), h * 0.3, 40, 24, 0, 0, 7); m.stroke();
  m.fillStyle = '#fde04780'; m.fillRect(w * 0.5, h * 0.62, w * 0.3, 22);
  made.set(key, [page, ink]);
  return made.get(key)!;
}

interface Shown { page: number; half: boolean }
function Reader() { // eslint-disable-line react-refresh/only-export-components
  const area = useRef<HTMLDivElement>(null), paper = useRef<HTMLDivElement>(null), page = useRef<HTMLCanvasElement>(null), ink = useRef<HTMLCanvasElement>(null);
  const [now, setNow] = useState<Shown>({ page: 1, half: false });
  const [splits, setSplits] = useState<Split[]>(() => readSplits(JSON.parse(q.get('splits') ?? '[]')));
  const [mark, setMark] = useState<number | null>(null);
  const land = useRef<'top' | 'bottom'>('top'), glide = useRef(scrollFirst());
  const halves = q.has('half'), tall = Number(q.get('tall'));
  const cut = splitOn(splits, now.page, null, TALL);
  const h = tall ? Math.round(innerHeight * tall) : Math.min(innerHeight, innerWidth * 1.33), w = Math.min(innerWidth, h / 1.33);

  /** The halves as they stand, from two whole pages already drawn. */
  const lay = (half: number | null) => {
    for (const [i, c] of [page.current!, ink.current!].entries()) {
      const mine = drawn(now.page, w, h)[i], ctx = c.getContext('2d')!;
      if (c.width !== mine.width || c.height !== mine.height) { c.width = mine.width; c.height = mine.height; } else ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(mine, 0, 0);
      if (half === null) continue;
      const next = drawn(now.page + 1, w, h)[i], y = Math.floor(c.height * half);
      ctx.clearRect(0, 0, c.width, y);
      if (y) ctx.drawImage(next, 0, 0, c.width, y, 0, 0, c.width, y);
    }
  };
  useLayoutEffect(() => {
    lay(now.half ? cut : null);
    page.current!.style.cssText = `width:${w}px;height:${h}px`;
    area.current!.scrollTop = land.current === 'bottom' ? area.current!.scrollHeight : 0;
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  const turn = (by: 1 | -1) => {
    glide.current.stop();
    setMark(null);
    land.current = by > 0 ? 'top' : 'bottom';
    const fits = h <= innerHeight + 1;
    if (now.half) setNow(by > 0 ? { page: now.page + 1, half: false } : { page: now.page, half: false });
    else if (by > 0 && halves && fits && now.page < PAGES && cut !== null) setNow({ page: now.page, half: true });
    else { const to = Math.min(PAGES, Math.max(1, now.page + by)); if (to !== now.page) setNow({ page: to, half: false }); }
  };
  const step = (by: 1 | -1) => {
    const a = area.current!, p = paper.current!.getBoundingClientRect(), box = a.getBoundingClientRect();
    const to = glide.current.press(by, { top: a.scrollTop, max: a.scrollHeight - a.clientHeight, seen: a.clientHeight });
    if (to === null) { turn(by); return; }
    setMark(markAt(by, box, p));
    if (q.has('still')) { glide.current.stop(); a.scrollTop = to; return; }
    const tick = () => { const y = glide.current.at(performance.now()); if (y === null) return; a.scrollTop = y; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { const by = ['ArrowRight', 'PageDown', 'ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft', 'PageUp', 'ArrowUp'].includes(e.key) ? -1 : 0; if (by) { e.preventDefault(); step(by as 1); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });
  useEffect(() => { Object.assign(window, { turns: { now, splits, mark, step } }); });
  const set = (p: number, y: number) => { const list = withSplit(splits, p, splitAt(y, null, TALL)); setSplits(list); if (y === 1) setNow({ page: now.page, half: false }); };
  // The reader's own rule is in its `down`, `move` and `end`. Here: a drag from the dot is the line's.
  const grip = useRef<SplitGrip>(null), from = useRef<number | null>(null);
  const pull = (e: PointerEventOf) => { if (from.current !== null && Math.abs(e.clientY - from.current) > 10) grip.current?.drag(e.clientY - from.current, e.timeStamp); };
  return (
    <div className="stage"
      onPointerDown={e => { if ((e.target as Element).closest('.dir-part-reader-split-dot')) { from.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); } }}
      onPointerMove={pull} onPointerCancel={() => { if (from.current !== null) grip.current?.back(); from.current = null; }}
      onPointerUp={e => { if (from.current !== null) { pull(e); grip.current?.drop(); from.current = null; return; } const x = e.clientX / innerWidth; if (x < 0.25) step(-1); else if (x > 0.75) step(1); }}>
      <div className="area" ref={area}>
        <div className="dir-part-reader-page" ref={paper}>
          <canvas ref={page} />
          <canvas ref={ink} />
          <ScrollMark key={`${now.page} ${mark}`} at={mark} />
          {now.half && cut !== null && <SplitLine key={now.page} ref={grip} at={cut} onMove={y => lay(y)} onSet={y => set(now.page, y)} onDrop={() => lay(cut)} onEvery={y => set(0, y)} />}
        </div>
      </div>
      <button className="arrow" style={{ left: 4 }} tabIndex={-1} aria-label="Previous page">‹</button>
      <button className="arrow" style={{ right: 4 }} tabIndex={-1} aria-label="Next page">›</button>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<Reader />);
