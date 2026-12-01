// Minimal, robust PNG codec used by the receiver to read delivered pages.
// It does a full decode: signature and IHDR checks, chunk walking (so that
// unknown/ancillary chunks are tolerated), zlib via DecompressionStream,
// scanline unfiltering, expansion to 8-bit RGBA and sRGB normalization of
// colour channels. It also records the exact IHDR parameters so callers can
// enforce "8-bit sRGB RGBA" compatibility.
import { crc32 } from './hash.js';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

export class PngError extends Error {
  constructor(code, message) { super(message); this.name = 'PngError'; this.code = code; }
}

export function isPng(bytes) {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) if (bytes[i] !== SIGNATURE[i]) return false;
  return true;
}

const COLOR_MODELS = {
  0: { channels: 1, name: 'grayscale' },
  2: { channels: 3, name: 'rgb' },
  3: { channels: 1, name: 'indexed' },
  4: { channels: 2, name: 'grayscale-alpha' },
  6: { channels: 4, name: 'rgba' },
};

const SRGB_FROM = { 1: 'gama', 4: 'srgb', 0: 'none' };

function readChunks(bytes, onChunk) {
  let offset = 8;
  let sawHeader = false, sawEnd = false;
  while (offset + 8 <= bytes.length) {
    const length = readU32(bytes, offset);
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (length > 0x7fffffff || dataEnd + 4 > bytes.length) throw new PngError('truncated', `数据块 ${type} 越界`);
    const expected = readU32(bytes, dataEnd);
    const actual = crc32(bytes, offset + 4, dataEnd);
    if (expected !== actual) throw new PngError('crc', `数据块 ${type} 的 CRC 校验失败`);
    const data = bytes.subarray(dataStart, dataEnd);
    if (!sawHeader && type !== 'IHDR') throw new PngError('order', 'IHDR 必须是第一个数据块');
    if (type === 'IHDR') { if (sawHeader) throw new PngError('order', 'IHDR 重复'); sawHeader = true; }
    if (type === 'IEND') { sawEnd = true; onChunk(type, data); break; }
    onChunk(type, data);
    offset = dataEnd + 4;
  }
  if (!sawHeader) throw new PngError('header', '缺少 IHDR');
  if (!sawEnd) throw new PngError('truncated', '缺少 IEND');
}

function readU32(bytes, offset) {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function readU16(bytes, offset) {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

async function inflate(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new PngError('codec', '当前环境不支持 zlib 解压');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function paeth(a, b, c) {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

// sRGB transfer functions (per the PNG spec / IEC 61966-2-1).
function srgbToLinear(v) {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function gammaToLinear(v, gamma) {
  const s = v / 255;
  // PNG gAMA stores the *display exponent*; 1/2.2 ≈ 0.45455.
  return Math.pow(s, 1 / gamma);
}

/**
 * Decode a PNG into normalised 8-bit sRGB RGBA.
 * Returns { width, height, data, ihdr, colorType, bitDepth, srgb }.
 * Throws PngError with a `code` for signature/CRC/truncation/codec problems.
 */
export async function decodePng(bytes) {
  if (!isPng(bytes)) throw new PngError('signature', '不是 PNG 文件');
  const ihdr = {};
  const idat = [];
  let plte = null;
  let trns = null;
  let gamma = 1.0;
  let gammaUnit = 0;
  let srgbRendering = null;
  readChunks(bytes, (type, data) => {
    if (type === 'IHDR') {
      if (data.length !== 13) throw new PngError('header', 'IHDR 长度无效');
      ihdr.width = readU32(data, 0);
      ihdr.height = readU32(data, 4);
      ihdr.bitDepth = data[8];
      ihdr.colorType = data[9];
      ihdr.compression = data[10];
      ihdr.filter = data[11];
      ihdr.interlace = data[12];
      if (!(ihdr.width > 0 && ihdr.height > 0) || ihdr.width > 32768 || ihdr.height > 32768) throw new PngError('header', '图像尺寸无效');
      if (ihdr.compression !== 0 || ihdr.filter !== 0) throw new PngError('header', '不支持的压缩或过滤方法');
    } else if (type === 'PLTE') {
      plte = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'gAMA') {
      if (data.length === 4) { gamma = readU32(data, 0) / 100000; gammaUnit = 1; }
    } else if (type === 'sRGB') {
      if (data.length === 1) srgbRendering = data[0];
      gammaUnit = 4;
    }
  });
  const { width, height, bitDepth, colorType } = ihdr;
  const model = COLOR_MODELS[colorType];
  if (!model) throw new PngError('header', `不支持的色彩类型 ${colorType}`);
  if (![1, 2, 4, 8, 16].includes(bitDepth)) throw new PngError('header', `不支持的位深 ${bitDepth}`);
  if (ihdr.interlace !== 0 && ihdr.interlace !== 1) throw new PngError('header', `不支持的隔行方式 ${ihdr.interlace}`);
  if (model.name === 'indexed' && !plte) throw new PngError('header', '索引色图像缺少 PLTE');

  const channels = model.channels;
  const bitsPerPixel = channels * bitDepth;
  const bytesPerPixel = Math.max(1, Math.ceil(bitsPerPixel / 8));
  const bytesPerRow = Math.ceil(width * bitsPerPixel / 8);

  const raw = await inflate(concat(idat));
  const expected = (bytesPerRow + 1) * height;
  if (raw.length < expected) throw new PngError('truncated', '像素数据不足');

  const rgba = new Uint8ClampedArray(width * height * 4);

  const passes = ihdr.interlace === 1
    ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]
    : [[0, 0, 1, 1]];

  let cursor = 0;
  for (const [startX, startY, stepX, stepY] of passes) {
    const passWidth = Math.ceil((width - startX) / stepX);
    const passHeight = Math.ceil((height - startY) / stepY);
    if (passWidth <= 0 || passHeight <= 0) continue;
    const stride = Math.ceil(passWidth * bitsPerPixel / 8);
    const prior = new Uint8Array(stride);
    const current = new Uint8Array(stride);
    for (let row = 0; row < passHeight; row++) {
      if (cursor + 1 + stride > raw.length) throw new PngError('truncated', '行数据不足');
      const filter = raw[cursor++];
      const line = raw.subarray(cursor, cursor + stride);
      cursor += stride;
      for (let i = 0; i < stride; i++) {
        const left = i >= bytesPerPixel ? current[i - bytesPerPixel] : 0;
        const up = prior[i];
        const upLeft = i >= bytesPerPixel ? prior[i - bytesPerPixel] : 0;
        let value;
        switch (filter) {
          case 0: value = line[i]; break;
          case 1: value = line[i] + left; break;
          case 2: value = line[i] + up; break;
          case 3: value = line[i] + ((left + up) >> 1); break;
          case 4: value = line[i] + paeth(left, up, upLeft); break;
          default: throw new PngError('filter', `不支持的过滤类型 ${filter}`);
        }
        current[i] = value & 0xff;
      }
      const y = startY + row * stepY;
      writeRow(current, stride, passWidth, y, startX, stepX, { colorType, bitDepth, plte, trns, width, height }, rgba);
      prior.set(current);
    }
  }

  // Colour-space normalization: convert to linear light then back to sRGB so
  // that files carrying only a gAMA chunk with the same primaries still agree.
  const sourceTransfer = SRGB_FROM[gammaUnit];
  if (sourceTransfer === 'gama' && Math.abs(gamma - 0.45455) > 0.001) {
    normalizeGamma(rgba, gamma);
  }

  return {
    width, height, data: rgba, ihdr,
    colorType, bitDepth,
    srgb: { transfer: sourceTransfer, renderingIntent: srgbRendering, gamma },
  };
}

// Convert every non-transparent RGB sample from the file gamma into sRGB.
function normalizeGamma(rgba, gamma) {
  const LUT = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    const linear = gammaToLinear(v, gamma);
    const s = linear <= 0.0031308 ? 12.92 * linear : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055;
    LUT[v] = Math.round(Math.max(0, Math.min(1, s)) * 255);
  }
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue;
    rgba[i] = LUT[rgba[i]];
    rgba[i + 1] = LUT[rgba[i + 1]];
    rgba[i + 2] = LUT[rgba[i + 2]];
  }
}

function writeRow(rowData, stride, passWidth, y, startX, stepX, info, rgba) {
  const { colorType, bitDepth, plte, trns, width } = info;
  const scale = bitDepth === 16 ? 1 / 257 : 1;
  const sampleDepth = bitDepth === 16 ? 16 : 8;
  const getSample = (index) => {
    if (bitDepth === 16) return (rowData[index * 2] << 8) | rowData[index * 2 + 1];
    if (bitDepth === 8) return rowData[index];
    const bitPos = index * bitDepth;
    const byte = rowData[bitPos >> 3];
    const shift = 8 - bitDepth - (bitPos & 7);
    return (byte >> shift) & ((1 << bitDepth) - 1);
  };
  const max = (1 << Math.min(bitDepth, 16)) - 1;
  const to8 = (value) => bitDepth === 16 ? Math.round(value * scale) : Math.round(value * 255 / max);

  for (let px = 0; px < passWidth; px++) {
    const x = startX + px * stepX;
    const base = (y * width + x) * 4;
    let r = 0, g = 0, b = 0, a = 255;
    if (colorType === 0) {
      const v = to8(getSample(px));
      r = g = b = v;
      if (trns && trns.length >= 2 && getSample(px) === ((trns[0] << 8) | trns[1]) && bitDepth <= 16) a = 0;
    } else if (colorType === 2) {
      r = to8(getSample(px * 3)); g = to8(getSample(px * 3 + 1)); b = to8(getSample(px * 3 + 2));
      if (trns && trns.length >= 6) {
        const tr = (trns[0] << 8) | trns[1], tg = (trns[2] << 8) | trns[3], tb = (trns[4] << 8) | trns[5];
        if (getSample(px * 3) === tr && getSample(px * 3 + 1) === tg && getSample(px * 3 + 2) === tb) a = 0;
      }
    } else if (colorType === 3) {
      const index = getSample(px);
      const pi = index * 3;
      if (pi + 2 >= plte.length) throw new PngError('palette', 'PLTE 索引越界');
      r = plte[pi]; g = plte[pi + 1]; b = plte[pi + 2];
      if (trns && index < trns.length) a = trns[index];
    } else if (colorType === 4) {
      const v = to8(getSample(px * 2));
      r = g = b = v; a = to8(getSample(px * 2 + 1));
    } else if (colorType === 6) {
      r = to8(getSample(px * 4)); g = to8(getSample(px * 4 + 1));
      b = to8(getSample(px * 4 + 2)); a = to8(getSample(px * 4 + 3));
    }
    rgba[base] = r; rgba[base + 1] = g; rgba[base + 2] = b; rgba[base + 3] = a;
  }
}

function concat(parts) {
  let total = 0;
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}
