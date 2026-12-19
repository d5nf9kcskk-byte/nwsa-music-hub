/**
 * "Export everything" (docs/fair-copy/reader-standalone.md), the part that
 * reads: one person's pieces, recordings, pictures, setlists, marks and
 * settings, from their own account, made into ZIP files by the browser.
 * The plan is exportPlan.ts (pure), the ZIP zip.ts (pure); the screen is
 * AccountPanel.tsx. Everything is read with the person's own sign-in,
 * through the same access rules as the app's own reads; nothing is sent
 * anywhere. A marked copy of a piece is not made here: the reader's own Save
 * makes one, piece by piece. Loaded only when the person taps Export.
 */
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { getBlob, ref } from 'firebase/storage';
import { db } from '../director/firebase';
import { storage } from '../director/firebaseAuth';
import { itemsFrom, libraryPath } from '../shared/library';
import { audioOf, audioPath } from '../shared/libraryAudio';
import { markImagePath, markKey, pagesPath } from '../director/member/markings';
import { exportFiles, exportParts, manifest, type ManifestPiece } from './exportPlan';
import { zipParts } from './zip';

export interface Export { account: string; pieces: ManifestPiece[]; parts: ManifestPiece[][]; text: string; pictures: string[] }

/** Read the person's lists, marks and settings, and plan the parts. No PDF is read yet. */
export async function planExport(owner: string, account: string): Promise<Export> {
  if (!db) throw new Error('no account here');
  const files = await getDocs(collection(db, `library/${owner}/files`));
  const pieces: ManifestPiece[] = [];
  const pictures = new Set<string>();
  for (const f of files.docs) {
    const d = f.data();
    if (d.state !== 'ready') continue;
    const key = await markKey(libraryPath(owner, f.id));
    const [part, pages] = await Promise.all([getDoc(doc(db, `markings/${owner}/parts/${key}`)), getDocs(collection(db, pagesPath(owner, key)))]);
    const marks: ManifestPiece['marks'] = { settings: part.exists() ? part.get('prefs') ?? null : null, pages: {} };
    for (const p of pages.docs) {
      const strokes = p.get('strokes') as Record<string, { tool?: unknown; i?: unknown; x?: unknown }> | undefined;
      marks.pages[p.id] = { sha256: p.get('sha256'), strokes };
      for (const s of Object.values(strokes ?? {})) if (s?.tool === 'im' && typeof s.i === 'string' && s.x === undefined) pictures.add(s.i);
    }
    const audio = audioOf(d.audio);
    pieces.push({
      id: f.id, title: String(d.title ?? 'Untitled'), composer: String(d.composer ?? ''), tags: Array.isArray(d.tags) ? d.tags.map(String) : [],
      size: Number(d.size) || 0, at: Number(d.at) || 0, sha256: typeof d.sha256 === 'string' ? d.sha256 : undefined,
      ...(audio?.state === 'ready' ? { audio: audio.size, audioType: audio.type } : {}), marks,
    });
  }
  pieces.sort((a, b) => a.title.localeCompare(b.title));
  const lists = await getDocs(collection(db, `library/${owner}/setlists`));
  const setlists = lists.docs.map(s => ({ name: String(s.get('name') ?? ''), ids: itemsFrom(s.get('items')).flatMap(i => (i.k === 'lib' ? [i.id] : [])) }));
  return { account, pieces, parts: exportParts(pieces), text: manifest(account, pieces, setlists), pictures: [...pictures] };
}

const bytesOf = async (path: string) => new Uint8Array(await (await getBlob(ref(storage!, path))).arrayBuffer());

/**
 * One part as a ZIP file, read from the account now. The first part also
 * holds library.json and the pictures on the marks. `progress(done, of)`
 * after each file. A piece that cannot be read stops the part, with its name.
 */
export async function buildPart(owner: string, plan: Export, index: number, progress: (done: number, of: number) => void): Promise<File> {
  if (!storage) throw new Error('no account here');
  const names = exportFiles(plan.pieces);
  const part = plan.parts[index];
  const out: { name: string; bytes: Uint8Array }[] = [];
  const first = index === 0;
  const of = part.length + (first ? plan.pictures.length : 0);
  let done = 0;
  if (first) out.push({ name: 'library.json', bytes: new TextEncoder().encode(plan.text) });
  for (const p of part) {
    const where = names.get(p.id)!;
    try {
      out.push({ name: where.pdf, bytes: await bytesOf(libraryPath(owner, p.id)) });
      if (where.audio) out.push({ name: where.audio, bytes: await bytesOf(audioPath(owner, p.id)) });
    } catch {
      throw new Error(`“${p.title}” could not be read. Check your internet, then try again.`);
    }
    progress(++done, of);
  }
  if (first) {
    // A picture that cannot be read is left out (its mark still says where it was); the music matters more.
    for (const id of plan.pictures) {
      const bytes = await bytesOf(markImagePath(owner, id)).catch(() => null);
      if (bytes) out.push({ name: `pictures/${id}.jpg`, bytes });
      progress(++done, of);
    }
  }
  const stamp = new Date().toISOString().slice(0, 10);
  const name = plan.parts.length > 1 ? `My music ${stamp} part ${index + 1} of ${plan.parts.length}.zip` : `My music ${stamp}.zip`;
  return new File(zipParts(out) as BlobPart[], name, { type: 'application/zip' });
}
