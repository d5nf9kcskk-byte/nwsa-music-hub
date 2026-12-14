import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Camera, X } from 'lucide-react';
import { MAX_SCAN_PAGES, SCAN_EDGE_PX, fitWithin } from '../../shared/library';

/**
 * Scan paper into the library with the phone's camera (#reader-library,
 * docs/reader-library.md). The browser's own camera input takes each photo;
 * pdf-lib (already in the app) puts them in one PDF, a page a photo, and the
 * library imports that PDF like any other, under the same limits. No
 * recognition of the music, no straightening: a photo of the page, as taken.
 *
 * Each photo is drawn down to SCAN_EDGE_PX on its long side and kept as a
 * JPEG, so a scanned piece is a few hundred KB a page, not a camera's 5 MB.
 */

type Page = { url: string; jpeg: Uint8Array; w: number; h: number };

/** One photo as a page-sized JPEG. `createImageBitmap` turns it the way the camera held it. */
async function toPage(photo: File): Promise<Page> {
  const bmp = await createImageBitmap(photo);
  const { w, h } = fitWithin(bmp.width, bmp.height, SCAN_EDGE_PX);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')?.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise<Blob | null>(done => c.toBlob(done, 'image/jpeg', 0.8));
  c.width = c.height = 0;
  if (!blob) throw new Error('no jpeg');
  return { url: URL.createObjectURL(blob), jpeg: new Uint8Array(await blob.arrayBuffer()), w, h };
}

/** The pages as one PDF: SCAN_EDGE_PX is a letter page's long side, so a photo of a page prints at its size. */
async function toPdf(pages: readonly Page[]): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const pt = 792 / SCAN_EDGE_PX;
  for (const p of pages) {
    const img = await doc.embedJpg(p.jpeg);
    doc.addPage([p.w * pt, p.h * pt]).drawImage(img, { x: 0, y: 0, width: p.w * pt, height: p.h * pt });
  }
  return doc.save();
}

export function Scan({ disabled, muted, onPdf }: { disabled: boolean; muted: CSSProperties; onPdf: (pdf: File) => void }) {
  const [pages, setPages] = useState<Page[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const camera = useRef<HTMLInputElement>(null);
  // The thumbnails' addresses are let go when their page goes, and when the library closes.
  const held = useRef<Page[]>([]);
  useEffect(() => { held.current = pages; }, [pages]);
  useEffect(() => () => { for (const p of held.current) URL.revokeObjectURL(p.url); }, []);
  const drop = (gone: readonly Page[]) => { for (const p of gone) URL.revokeObjectURL(p.url); };

  async function take(photos: File[]) {
    setError('');
    setBusy(true);
    try {
      const room = MAX_SCAN_PAGES - pages.length;
      const more: Page[] = [];
      for (const photo of photos.slice(0, room)) more.push(await toPage(photo));
      setPages(was => [...was, ...more]);
      if (photos.length > room) setError(`A scan holds ${MAX_SCAN_PAGES} pages at most.`);
    } catch {
      setError('That photo could not be read. Take it again.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setError('');
    setBusy(true);
    try {
      const bytes = await toPdf(pages);
      drop(pages);
      setPages([]);
      onPdf(new File([bytes as BlobPart], `Scan ${new Date().toISOString().slice(0, 10)}.pdf`, { type: 'application/pdf' }));
    } catch {
      setError('The scan could not be made into a PDF. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="dir-tool-btn" disabled={disabled || busy || pages.length >= MAX_SCAN_PAGES} onClick={() => camera.current?.click()}>
        <Camera size={16} aria-hidden /> {pages.length ? 'Add a page' : 'Scan pages'}
      </button>
      {/* The browser's own camera: on a phone it opens the back camera; on a computer it picks a picture. */}
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden
        onChange={e => { const photos = Array.from(e.target.files ?? []); e.target.value = ''; if (photos.length) void take(photos); }} />
      {(pages.length > 0 || error) && (
        <div className="dir-library-scan">
          {pages.length > 0 && <>
            <p role="status" style={muted}>{pages.length} {pages.length === 1 ? 'page' : 'pages'} scanned, in this order.</p>
            <ol>
              {pages.map((p, i) => (
                <li key={p.url}>
                  <img src={p.url} alt={`Page ${i + 1}`} />
                  <button type="button" className="dir-tool-btn" aria-label={`Take page ${i + 1} out`} onClick={() => { drop([p]); setPages(was => was.filter(x => x !== p)); }}><X size={16} aria-hidden /></button>
                </li>
              ))}
            </ol>
            <div className="dir-library-actions">
              <button type="button" className="dir-tool-btn" disabled={disabled || busy} onClick={() => { void save(); }}>{busy ? 'Working…' : 'Save as a piece'}</button>
              <button type="button" className="dir-tool-btn" disabled={busy} onClick={() => { drop(pages); setPages([]); setError(''); }}>Discard</button>
            </div>
          </>}
          {error && <p role="alert" className="dir-member-error">{error}</p>}
        </div>
      )}
    </>
  );
}
