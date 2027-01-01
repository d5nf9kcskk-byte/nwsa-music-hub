import { detectPlatform } from '../../public/platform';

declare const __ORG_STANDALONE__: boolean;

/**
 * Save and Print work from the bytes already on the device (offline too):
 * never a download URL or token, the part stays members-only.
 * Phones and tablets get the share sheet (Save to Files, forScore, Print on
 * iOS); `<a download>` on a blob is unreliable in an iPhone Home Screen app.
 * A computer downloads the file, and prints the PDF itself from a hidden frame.
 * Android's share sheet has no Print, so there the button says Share.
 * A phone or tablet with no share sheet for files gets no Save at all, and
 * never a download: that is the shape of WebKit bug 290847.
 */
export const isTouch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export const sharesInstead = () => isTouch() && typeof navigator.canShare === 'function' && detectPlatform() !== 'ios';
export const canSave = () => !isTouch() || !!navigator.canShare?.({ files: [new File(['%'], 'part.pdf', { type: 'application/pdf' })] });

/** 'again': the device would not open its sheet because the tap was too long ago (a marked copy took a moment to make). */
export async function sharePart(file: File): Promise<boolean | 'again'> {
  if (!isTouch() || !navigator.canShare?.({ files: [file] })) return false;
  try { await navigator.share({ files: [file] }); } catch (e) { if ((e as { name?: string } | null)?.name === 'NotAllowedError') return 'again'; /* else: closed the sheet */ }
  return true;
}

export function downloadPart(file: File) {
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function printPart(file: File) {
  if (!__ORG_STANDALONE__) window.dispatchEvent(new CustomEvent('hub:print', { detail: file.name })); // #history
  const url = URL.createObjectURL(file);
  const frame = Object.assign(document.createElement('iframe'), { src: url, title: file.name });
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  frame.onload = () => {
    try { frame.contentWindow?.focus(); frame.contentWindow?.print(); }
    catch { window.open(url, '_blank'); } // a browser that will not print a framed PDF: its own tab
  };
  document.body.append(frame);
  setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 10 * 60_000);
}

export const asFile = (bytes: Uint8Array, fileName: string) => new File([bytes as BlobPart], fileName, { type: 'application/pdf' });
export async function savePart(f: File) { const did = await sharePart(f); if (!did && !isTouch()) downloadPart(f); return did; }
export async function printOrShare(f: File) { const did = await sharePart(f); if (!did) printPart(f); return did; }
