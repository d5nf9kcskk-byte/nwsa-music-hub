/** One page drawn whole on a canvas of its own, for the screens that lie over the reader (Jump, Smart buttons, Crop). */
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { letGoUnlessHeld } from './heldPages';

export type Size = { width: number; height: number };

/** `n`: the page; `px`: how wide it is drawn, in pixels. `ink` draws the marks on it in its points, twice: what lies under
 *  the ink first (`wo`). `of` is the page that is up now, and how large it is: the one before, until this one is whole. */
export function usePagePicture(doc: PDFDocumentProxy, n: number, px: number, ink?: (ctx: CanvasRenderingContext2D, wo: boolean) => void) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [of, setOf] = useState<{ n: number; size: Size } | null>(null);
  const [bad, setBad] = useState(0), [tries, setTries] = useState(0);
  useEffect(() => {
    let dead = false, task: { cancel: () => void } | null = null;
    void (async () => {
      const page = await doc.getPage(n), off = document.createElement('canvas');
      try {
        const size = page.getViewport({ scale: 1 }), scale = px / size.width, vp = page.getViewport({ scale });
        // Off screen first: the page before stays up until this one is whole.
        const ctx = off.getContext('2d');
        off.width = Math.ceil(vp.width); off.height = Math.ceil(vp.height);
        if (dead || !ctx) return;
        const t = page.render({ canvas: off, viewport: vp, annotationMode: 0 });
        task = t;
        await t.promise;
        const c = canvas.current;
        if (dead || !c) return;
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ink?.(ctx, true);
        ctx.globalCompositeOperation = 'multiply';
        ink?.(ctx, false);
        c.width = off.width; c.height = off.height;
        c.getContext('2d')?.drawImage(off, 0, 0);
        setOf({ n, size: { width: size.width, height: size.height } });
        setBad(0);
        // Drawn or called off: an iPhone keeps what is not let go by hand, and runs out.
      } finally { off.width = off.height = 0; letGoUnlessHeld(page); }
    })().catch(() => { if (!dead) setBad(n); });
    return () => { dead = true; task?.cancel(); };
    // The marks as they stand when the page is drawn: none can be made while such a screen is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, n, tries]);
  return { canvas, of, ready: of?.n === n, bad: bad === n, again: () => { setBad(0); setTries(k => k + 1); } };
}
