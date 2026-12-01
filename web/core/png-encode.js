// Minimal 8-bit RGBA PNG encoder.
//
// The workbench exports exactly these bytes, so the receipt pinned at build time
// describes the delivered file precisely. Tests also use it to re-save the same
// samples with a different filter strategy and extra ancillary chunks, proving
// that the receiver compares decoded samples rather than raw file bytes.
import { crc32 } from './hash.js';

const SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function chunk(type, data) {
  const typeBytes = new TextEncoder().encode(type);
  const out = new Uint8Array(12 + data.length);
  writeU32(out, 0, data.length);
  out.set(typeBytes, 4);
  out.set(data, 8);
  writeU32(out, 8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}

function writeU32(target, offset, value) {
  target[offset] = (value >>> 24) & 0xff;
  target[offset + 1] = (value >>> 16) & 0xff;
  target[offset + 2] = (value >>> 8) & 0xff;
  target[offset + 3] = value & 0xff;
}

function paeth(a, b, c) {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function filterScanlines(data, width, height, filterType) {
  const stride = width * 4;
  const out = new Uint8Array((stride + 1) * height);
  const prior = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const row = data.subarray(y * stride, y * stride + stride);
    const at = y * (stride + 1);
    out[at] = filterType;
    for (let i = 0; i < stride; i++) {
      const left = i >= 4 ? row[i - 4] : 0;
      const up = prior[i];
      const upLeft = i >= 4 ? prior[i - 4] : 0;
      let value;
      switch (filterType) {
        case 0: value = row[i]; break;
        case 1: value = row[i] - left; break;
        case 2: value = row[i] - up; break;
        case 3: value = row[i] - ((left + up) >> 1); break;
        case 4: value = row[i] - paeth(left, up, upLeft); break;
        default: throw new Error(`未知过滤类型 ${filterType}`);
      }
      out[at + 1 + i] = value & 0xff;
    }
    prior.set(row);
  }
  return out;
}

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * @param image {width,height,data:Uint8ClampedArray|Uint8Array}
 * @param options { filterType?: 0..4, text?: string }
 * @returns {Promise<Uint8Array>}
 */
export async function encodePng({ width, height, data }, options = {}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new Error('PNG 尺寸无效。');
  if (data.length !== width * height * 4) throw new Error('PNG 像素数据长度与尺寸不符。');
  const filterType = options.filterType ?? 0;
  const ihdr = new Uint8Array(13);
  writeU32(ihdr, 0, width);
  writeU32(ihdr, 4, height);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 6;   // RGBA
  ihdr[10] = 0;  // compression
  ihdr[11] = 0;  // filter method
  ihdr[12] = 0;  // no interlace

  const compressed = await deflate(filterScanlines(data, width, height, filterType));
  // Declare the colour space explicitly: 8-bit sRGB RGBA, as agreed for delivery.
  const srgb = new Uint8Array([0]); // rendering intent: perceptual
  const chunks = [SIGNATURE, chunk('IHDR', ihdr), chunk('sRGB', srgb)];
  if (options.text) chunks.push(chunk('tEXt', new TextEncoder().encode(`Comment\0${options.text}`)));
  chunks.push(chunk('IDAT', compressed), chunk('IEND', new Uint8Array(0)));

  let total = 0;
  for (const part of chunks) total += part.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of chunks) { out.set(part, offset); offset += part.length; }
  return out;
}
