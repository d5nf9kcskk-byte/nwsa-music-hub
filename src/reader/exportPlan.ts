/**
 * "Export everything" (docs/fair-copy/reader-standalone.md): how one
 * person's library is cut into ZIP files a browser can build and hand over.
 * Pure: imports nothing, runs nothing at import. Pinned by
 * readerExport.selfcheck.ts.
 *
 * A browser builds a ZIP in memory, and a phone has little of it, so a large
 * library comes as several files of at most EXPORT_PART_BYTES, each made and
 * handed over by its own tap (a phone shares a file only from a tap). The
 * lists, settings and marks (one JSON file) go in the first part. A piece
 * larger than a part goes alone in its own part.
 */

/** One ZIP at most: a phone holds a part in memory while it is made. */
export const EXPORT_PART_BYTES = 250 * 1024 * 1024;

export interface ExportPiece { id: string; title: string; size: number; audio?: number }

/** The pieces in each part, in the order given, none left out, none twice. */
export function exportParts<T extends ExportPiece>(pieces: readonly T[], limit = EXPORT_PART_BYTES): T[][] {
  const parts: T[][] = [[]];
  let used = 0;
  for (const p of pieces) {
    const size = p.size + (p.audio ?? 0);
    const last = parts[parts.length - 1];
    if (last.length && used + size > limit) { parts.push([p]); used = size; }
    else { last.push(p); used += size; }
  }
  return parts;
}

/** Names Windows keeps for its devices: a file may not be called one. */
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

/** A file name a phone, a Mac and Windows all take, unique within one export (letters' case aside). */
export function fileNames(titles: readonly string[], ext: string): string[] {
  const taken = new Set<string>();
  return titles.map(t => {
    const safe = [...t.normalize('NFC')].map(c => (c < ' ' || '\\/:*?"<>|'.includes(c) ? ' ' : c)).join('');
    let base = [...safe.replace(/\s+/g, ' ').replace(/^[\s.]+/, '').replace(/[\s.]+$/, '')].slice(0, 100).join('').trim() || 'Untitled';
    if (RESERVED.test(base)) base = `${base} piece`;
    let name = `${base}.${ext}`;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} (${n}).${ext}`;
    taken.add(name.toLowerCase());
    return name;
  });
}

/** A recording's file ending, by its type (src/shared/libraryAudio.ts AUDIO_TYPES). */
export const audioExt = (type: unknown): string => type === 'audio/mpeg' ? 'mp3' : type === 'audio/wav' ? 'wav' : 'm4a';

export interface ManifestPiece extends ExportPiece {
  composer: string; tags: string[]; at: number; sha256?: string; audioType?: string;
  marks: { settings: unknown; pages: Record<string, { sha256?: unknown; strokes?: unknown }> };
}

/** Where each piece's files go in the export: `music/<title>.pdf`, and `recordings/<title>.<ending>` beside it. */
export function exportFiles(pieces: readonly ManifestPiece[]): Map<string, { pdf: string; audio?: string }> {
  const pdf = fileNames(pieces.map(p => p.title), 'pdf');
  const out = new Map<string, { pdf: string; audio?: string }>();
  pieces.forEach((p, i) => out.set(p.id, {
    pdf: `music/${pdf[i]}`,
    ...(p.audio ? { audio: `recordings/${pdf[i].replace(/\.pdf$/, '')}.${audioExt(p.audioType)}` } : {}),
  }));
  return out;
}

/**
 * `library.json`, the first part's list of everything: each piece's title,
 * composer, tags, when it was added, its sha256, where its files are in the
 * export, and its marks and settings as the reader stores them (positions in
 * PDF points from the top-left of each page); each setlist by name, its
 * pieces named by their file in the export.
 */
export function manifest(
  account: string, pieces: readonly ManifestPiece[], setlists: readonly { name: string; ids: string[] }[], now = Date.now(),
): string {
  const files = exportFiles(pieces);
  return JSON.stringify({
    exportedAt: new Date(now).toISOString(),
    account,
    marksAre: 'Strokes as the reader keeps them: points in PDF points from the top-left of each page, at the size the page is shown at scale 1.',
    pieces: pieces.map(p => ({
      title: p.title, composer: p.composer, tags: p.tags, added: new Date(p.at).toISOString(), sha256: p.sha256 ?? null,
      file: files.get(p.id)!.pdf, recording: files.get(p.id)!.audio ?? null,
      settings: p.marks.settings ?? null, marks: p.marks.pages,
    })),
    setlists: setlists.map(s => ({ name: s.name, pieces: s.ids.map(id => files.get(id)?.pdf).filter(Boolean) })),
  }, null, 1);
}
