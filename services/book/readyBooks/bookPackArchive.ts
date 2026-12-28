import type { BookPackPlan } from './bookPackPlan';
import { MAX_BOOK_ASSET_BYTES, readBoundedBookAsset } from './readBoundedBookAsset';
import { withBookGeneration } from './bookGenerationLease';

// Book packs contain three already-compressed PDFs (64 MiB total). ZIP32 STORE
// needs only the validated bytes, their CRCs and the offsets of the headers.
// Initialize only when an archive action actually starts using CRC; opening
// the shared page extraction entry must not evaluate archive work.
let crcTable: Uint32Array | undefined;

function updateCrc(crc: number, bytes: Uint8Array) {
  const table = crcTable ??= Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    return value;
  });
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 255];
  return crc;
}

async function fileCrc(bytes: Uint8Array, signal: AbortSignal) {
  const batch = 1024 * 1024;
  let crc = -1;
  for (let offset = 0; offset < bytes.length; offset += batch) {
    // Let the browser render progress and dispatch cancellation during a large file.
    if (offset > 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
    signal.throwIfAborted();
    crc = updateCrc(crc, bytes.subarray(offset, offset + batch));
  }
  return ~crc;
}

function encodeName(name: string) {
  if (!name || name.length > 0xffff || name === '.' || name === '..' || /[\\/]/.test(name) ||
      Array.from(name).some(char => char.charCodeAt(0) < 32 || (char.length === 1 && /[\ud800-\udfff]/.test(char)))) {
    throw new Error('BOOK_PACK_NAME');
  }
  const bytes = new TextEncoder().encode(name);
  // Retain Info-ZIP Unicode Path for readers that ignore general-purpose bit 11.
  const extraLength = bytes.length === name.length ? 0 : 9 + bytes.length;
  if (bytes.length > 0xffff || extraLength > 0xffff) throw new Error('BOOK_PACK_NAME');
  const fields = new Uint8Array(bytes.length + extraLength);
  fields.set(bytes);
  if (extraLength) {
    const extra = new DataView(fields.buffer, bytes.length);
    extra.setUint16(0, 0x7075, true);
    extra.setUint16(2, extraLength - 4, true);
    extra.setUint8(4, 1);
    extra.setUint32(5, ~updateCrc(-1, bytes), true);
    fields.set(bytes, bytes.length + 9);
  }
  return { fields, nameLength: bytes.length, extraLength };
}

function fileHeaders(name: ReturnType<typeof encodeName>, size: number, crc: number, offset: number) {
  const local = new DataView(new ArrayBuffer(30));
  local.setUint32(0, 0x04034b50, true);
  local.setUint16(4, 10, true); // minimum reader version 1.0, method 0 (STORE)
  local.setUint16(6, 0x0800, true); // UTF-8
  const now = new Date();
  const time = (now.getUTCHours() << 11) | (now.getUTCMinutes() << 5) | (now.getUTCSeconds() >> 1);
  const date = ((now.getUTCFullYear() - 1980) << 9) | ((now.getUTCMonth() + 1) << 5) | now.getUTCDate();
  local.setUint16(10, time, true);
  local.setUint16(12, date, true);
  local.setUint32(14, crc, true);
  local.setUint32(18, size, true);
  local.setUint32(22, size, true);
  local.setUint16(26, name.nameLength, true);
  local.setUint16(28, name.extraLength, true);

  const central = new DataView(new ArrayBuffer(46));
  central.setUint32(0, 0x02014b50, true);
  central.setUint16(4, 20, true);
  new Uint8Array(central.buffer).set(new Uint8Array(local.buffer, 4), 6);
  central.setUint32(42, offset, true);
  return { local, central };
}

function endOfDirectory(count: number, size: number, offset: number) {
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, count, true);
  end.setUint16(10, count, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return end;
}

export async function buildBookPackArchive(
  plan: BookPackPlan,
  signal: AbortSignal,
  progress: (done: number, total: number) => void,
): Promise<Blob> {
  return withBookGeneration(async () => {
    signal.throwIfAborted();
    const entries = plan.entries.slice();
    if (entries.length !== 3 || new Set(entries.map(entry => entry.name)).size !== entries.length) {
      throw new Error('BOOK_PACK_NAME');
    }
    if (plan.bytes > MAX_BOOK_ASSET_BYTES || plan.bytes !== entries.reduce((sum, entry) => sum + entry.file.bytes, 0)) {
      throw new Error('BOOK_PACK_SIZE');
    }
    const names = entries.map(entry => encodeName(entry.name));
    const files: BlobPart[] = [];
    const directory: BlobPart[] = [];
    let offset = 0;
    let directorySize = 0;
    for (const [index, entry] of entries.entries()) {
      const bytes = await readBoundedBookAsset(entry.file, signal);
      const crc = await fileCrc(bytes, signal);
      signal.throwIfAborted();
      const name = names[index];
      const { local, central } = fileHeaders(name, bytes.length, crc, offset);
      files.push(local, name.fields, bytes);
      directory.push(central, name.fields);
      offset += local.byteLength + name.fields.length + bytes.length;
      directorySize += central.byteLength + name.fields.length;
      progress(index + 1, entries.length);
      signal.throwIfAborted();
    }
    const end = endOfDirectory(entries.length, directorySize, offset);
    return new Blob([...files, ...directory, end], { type: 'application/zip' });
  });
}
