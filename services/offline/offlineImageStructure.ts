type Read = (position: number, length: number) => Promise<string>;
const view = (bytes: string) => new DataView(Uint8Array.from(bytes, c => c.charCodeAt(0)).buffer);

// Bounded container checks, not image decoding. A file-type box on its own
// identifies a format but does not contain any image data.
async function hasHeifImage(prefix: string, size: number, read: Read) {
  let metadata = false;
  let media = false;
  let position = 0;
  for (let box = 0; box < 64 && position < size; box++) {
    if (position + 8 > size) return false;
    const bytes = await read(position, Math.min(16, size - position));
    const header = view(bytes);
    const kind = bytes.slice(4, 8);
    let length = header.getUint32(0);
    const headerSize = length === 1 ? 16 : 8;
    if (length === 1) {
      if (bytes.length < 16 || header.getUint32(8) !== 0) return false;
      length = header.getUint32(12);
    } else if (length === 0) length = size - position;
    if (length < headerSize || position + length > size) return false;
    if (!box && (length < headerSize + 8
      || !/(?:avif|avis|heic|heix|mif1|msf1)/.test(prefix.slice(headerSize, length)))) return false;
    if ((kind === 'meta' || kind === 'moov') && length >= headerSize + 12) metadata = true;
    if (kind === 'mdat' && length > headerSize) media = true;
    position += length;
  }
  return metadata && media && position === size;
}

function hasBmpPixels(prefix: string, size: number) {
  if (size < 26) return false;
  const header = view(prefix);
  const end = header.getUint32(2, true);
  const pixels = header.getUint32(10, true);
  const dib = header.getUint32(14, true);
  const core = dib === 12;
  if ((!core && dib < 40) || pixels < 14 + dib || pixels >= end || end > size) return false;
  const width = core ? header.getUint16(18, true) : header.getInt32(18, true);
  const height = core ? header.getUint16(20, true) : Math.abs(header.getInt32(22, true));
  const depth = header.getUint16(core ? 24 : 28, true);
  if (width <= 0 || !height || !depth || header.getUint16(core ? 22 : 26, true) !== 1) return false;
  const compression = core ? 0 : header.getUint32(30, true);
  const required = compression === 0 ? Math.ceil(width * depth / 32) * 4 * height : header.getUint32(34, true);
  return required > 0 && required <= end - pixels;
}

async function hasTiffPixels(prefix: string, size: number, read: Read) {
  if (size < 14) return false;
  const little = prefix.startsWith('II');
  const offset = view(prefix).getUint32(4, little);
  if (offset < 8 || offset + 2 > size) return false;
  const count = view(await read(offset, 2)).getUint16(0, little);
  if (!count || count > 256 || offset + 2 + count * 12 + 4 > size) return false;
  const fields = new Map<number, number[]>();
  // Check width, height, and every strip/tile byte range from the first IFD.
  for (let start = 0; start < count; start += 80) {
    const entries = view(await read(offset + 2 + start * 12, Math.min(count - start, 80) * 12));
    for (let i = 0; i < entries.byteLength; i += 12) {
      const tag = entries.getUint16(i, little);
      if (![256, 257, 273, 279, 324, 325].includes(tag)) continue;
      const type = entries.getUint16(i + 2, little);
      const n = entries.getUint32(i + 4, little);
      if ((type !== 3 && type !== 4) || !n || n > 256 || fields.has(tag)) return false;
      const unit = type === 3 ? 2 : 4;
      const at = n * unit > 4 ? entries.getUint32(i + 8, little) : offset + 2 + start * 12 + i + 8;
      if (at + n * unit > size) return false;
      const data = view(await read(at, n * unit));
      fields.set(tag, Array.from({ length: n }, (_, j) =>
        unit === 2 ? data.getUint16(j * unit, little) : data.getUint32(j * unit, little)));
    }
  }
  const starts = fields.get(273) ?? fields.get(324);
  const lengths = fields.get(279) ?? fields.get(325);
  return !!fields.get(256)?.[0] && !!fields.get(257)?.[0] && !!starts && !!lengths
    && starts.length === lengths.length
    && starts.every((at, i) => at >= 8 && lengths[i] > 0 && at + lengths[i] <= size);
}

export async function hasAdditionalImageStructure(prefix: string, size: number, read: Read) {
  const peek: Read = (offset, length) => offset + length <= prefix.length
    ? Promise.resolve(prefix.slice(offset, offset + length)) : read(offset, length);
  if (prefix.slice(4, 8) === 'ftyp') return hasHeifImage(prefix, size, peek);
  if (prefix.startsWith('BM')) return hasBmpPixels(prefix, size);
  if (prefix.startsWith('II\x2a\x00') || prefix.startsWith('MM\x00\x2a')) return hasTiffPixels(prefix, size, peek);
  if (/^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(prefix)) {
    const length = Math.min(1024, size);
    return /<\/svg\s*>\s*$/i.test(await peek(size - length, length));
  }
  return false;
}
