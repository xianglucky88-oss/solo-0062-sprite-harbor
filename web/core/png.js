// Minimal PNG reader/writer. The writer emits 8-bit non-interlaced colour type
// 6 (RGBA, with an sRGB chunk for colour artwork) or type 2 (RGB, without any
// colour-management chunk for normal artwork). The reader understands every
// 8-bit colour type and honours the tRNS transparency chunk, interlace aside.

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function isPng(bytes) {
  return bytes.length >= 8 && SIGNATURE.every((value, index) => bytes[index] === value);
}

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let index = 0; index < 4; index++) out[4 + index] = type.charCodeAt(index);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export function encodePng({ width, height, data }, { colorType = 6, srgb = true } = {}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error('PNG 尺寸无效。');
  }
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (!channels) throw new Error('仅支持 RGBA 与 RGB 两种 PNG 输出。');
  if (!data || data.length !== width * height * 4) throw new Error('像素缓冲区与尺寸不一致。');

  const stride = width * channels;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1);
    raw[row] = 0;
    const source = y * width * 4;
    if (channels === 4) {
      raw.set(data.subarray(source, source + width * 4), row + 1);
    } else {
      for (let x = 0; x < width; x++) {
        raw[row + 1 + x * 3] = data[source + x * 4];
        raw[row + 2 + x * 3] = data[source + x * 4 + 1];
        raw[row + 3 + x * 3] = data[source + x * 4 + 2];
      }
    }
  }
  const compressed = zlibDeflate(raw);

  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const parts = [Uint8Array.from(SIGNATURE), chunk('IHDR', ihdr)];
  if (srgb) parts.push(chunk('sRGB', Uint8Array.from([0])));
  parts.push(chunk('IDAT', compressed), chunk('IEND', new Uint8Array(0)));
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

// The writer is synchronous, so it emits stored (uncompressed) deflate blocks.
// They are always valid PNG data; the normal page is only 128×128 and colour
// pages are exported through the canvas encoder, which compresses normally.
function zlibDeflate(raw) {
  return storedDeflate(raw);
}

function storedDeflate(raw) {
  const blockSize = 65535;
  const blocks = Math.max(1, Math.ceil(raw.length / blockSize));
  const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  let offset = 0;
  out[offset++] = 0x78;
  out[offset++] = 0x01;
  for (let block = 0; block < blocks; block++) {
    const start = block * blockSize;
    const end = Math.min(raw.length, start + blockSize);
    const last = block === blocks - 1 ? 1 : 0;
    out[offset++] = last;
    const length = end - start;
    out[offset++] = length & 0xff;
    out[offset++] = (length >>> 8) & 0xff;
    out[offset++] = ~length & 0xff;
    out[offset++] = (~length >>> 8) & 0xff;
    out.set(raw.subarray(start, end), offset);
    offset += length;
  }
  let a = 1, b = 0;
  for (const byte of raw) { a = (a + byte) % 65521; b = (b + a) % 65521; }
  out[offset++] = (b >>> 8) & 0xff;
  out[offset++] = b & 0xff;
  out[offset++] = (a >>> 8) & 0xff;
  out[offset++] = a & 0xff;
  return out.subarray(0, offset);
}

async function inflate(bytes) {
  if (typeof DecompressionStream === 'function') {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  if (typeof require === 'function') {
    return new Uint8Array(require('node:zlib').inflateSync(bytes));
  }
  throw new Error('此环境不支持 PNG 解压。');
}

export async function decodePng(bytes) {
  if (!isPng(bytes)) throw new Error('不是有效的 PNG 文件。');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let width = 0, height = 0, depth = 0, colorType = 0, interlace = 0;
  let palette = null, transparency = null, compressed = [];
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const body = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      depth = body[8];
      colorType = body[9];
      interlace = body[12];
    } else if (type === 'PLTE') palette = Uint8Array.from(body);
    else if (type === 'tRNS') transparency = Uint8Array.from(body);
    else if (type === 'IDAT') compressed.push(body);
    else if (type === 'IEND') break;
    offset += 12 + length;
  }
  if (!width || !height) throw new Error('PNG 缺少 IHDR。');
  if (depth !== 8) throw new Error('仅支持 8 位 PNG。');
  if (interlace !== 0) throw new Error('不支持隔行 PNG。');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error('不支持的 PNG 颜色类型。');

  const merged = new Uint8Array(compressed.reduce((sum, part) => sum + part.length, 0));
  let cursor = 0;
  for (const part of compressed) { merged.set(part, cursor); cursor += part.length; }
  const raw = await inflate(merged);

  const stride = width * channels;
  const bpp = channels;
  const pixels = new Uint8Array(stride * height);
  const prior = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i++) {
      const left = i >= bpp ? out[i - bpp] : 0;
      const up = prior[i];
      const upperLeft = i >= bpp ? prior[i - bpp] : 0;
      let value = line[i];
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upperLeft;
        const pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upperLeft);
        value += pa <= pb && pa <= pc ? left : pb <= pc ? up : upperLeft;
      } else if (filter !== 0) throw new Error('PNG 行过滤类型无效。');
      out[i] = value;
    }
    prior.set(out);
  }

  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < width * height; index++) {
    const to = index * 4;
    if (colorType === 6) {
      const from = index * 4;
      data[to] = pixels[from]; data[to + 1] = pixels[from + 1];
      data[to + 2] = pixels[from + 2]; data[to + 3] = pixels[from + 3];
    } else if (colorType === 2) {
      const from = index * 3;
      data[to] = pixels[from]; data[to + 1] = pixels[from + 1];
      data[to + 2] = pixels[from + 2]; data[to + 3] = 255;
    } else if (colorType === 4) {
      const from = index * 2;
      data[to] = data[to + 1] = data[to + 2] = pixels[from];
      data[to + 3] = pixels[from + 1];
    } else if (colorType === 0) {
      data[to] = data[to + 1] = data[to + 2] = pixels[index];
      data[to + 3] = 255;
    } else if (colorType === 3) {
      if (!palette) throw new Error('索引 PNG 缺少调色板。');
      const entry = pixels[index];
      data[to] = palette[entry * 3] ?? 0;
      data[to + 1] = palette[entry * 3 + 1] ?? 0;
      data[to + 2] = palette[entry * 3 + 2] ?? 0;
      data[to + 3] = transparency && entry < transparency.length ? transparency[entry] : 255;
    }
  }
  return { width, height, data, colorType };
}
