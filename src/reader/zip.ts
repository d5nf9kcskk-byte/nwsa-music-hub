/**
 * A ZIP file of named files, stored as they are (no compression: PDFs are
 * compressed already). The reader's "Export everything" hands a person their
 * library in it (src/reader/readerExport.ts). Pure: imports nothing, runs
 * nothing at import. No dependency for forty lines. Pinned by
 * readerExport.selfcheck.ts, which reads the result back.
 * ponytail: classic ZIP, 4 GB a file at most; an export part is far smaller (exportPlan.ts).
 */

let table: Uint32Array | null = null;
/** The CRC-32 every ZIP reader checks each file against. */
export function crc32(bytes: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

export const ZIP_LIMIT = 0xFFFFFFFF;
/** Every file's date: 1 January 1980, the first a ZIP can say (a zero date is no date). */
const DOS_DATE = (0 << 9) | (1 << 5) | 1;

/** The ZIP's bytes, as parts to hand to a Blob (no single copy of the whole). Names are UTF-8. */
export function zipParts(files: readonly { name: string; bytes: Uint8Array }[]): Uint8Array[] {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.bytes);
    const size = f.bytes.length;
    const local = new Uint8Array(30 + name.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034B50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true); l.setUint16(12, DOS_DATE, true);
    l.setUint32(14, crc, true); l.setUint32(18, size, true); l.setUint32(22, size, true);
    l.setUint16(26, name.length, true); local.set(name, 30);
    const head = new Uint8Array(46 + name.length);
    const h = new DataView(head.buffer);
    h.setUint32(0, 0x02014B50, true); h.setUint16(4, 20, true); h.setUint16(6, 20, true); h.setUint16(8, 0x0800, true); h.setUint16(14, DOS_DATE, true);
    h.setUint32(16, crc, true); h.setUint32(20, size, true); h.setUint32(24, size, true);
    h.setUint16(28, name.length, true); h.setUint32(42, offset, true); head.set(name, 46);
    parts.push(local, f.bytes);
    central.push(head);
    offset += local.length + size;
    if (offset > ZIP_LIMIT) throw new Error('too big for one ZIP');
  }
  const dirSize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054B50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, dirSize, true); e.setUint32(16, offset, true);
  return [...parts, ...central, end];
}
