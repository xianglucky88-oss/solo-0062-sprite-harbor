// 零依赖 PNG 编解码：支持八位非隔行 PNG。
// 编码固定输出 8 位 RGBA（颜色类型 6）；解码兼容灰度、RGB、调色板、灰度+alpha、RGBA。
import { deflateSync, inflateSync } from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const crcTable = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, body) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(body.length, 0);
  header.write(type, 4, 'ascii');
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), body])), 0);
  return Buffer.concat([header, body, checksum]);
}

// image: { width, height, data: Uint8ClampedArray|Uint8Array(RGBA) }
export function encodePng(image) {
  const { width, height, data } = image;
  if (data.length !== width * height * 4) throw new Error('PNG 编码仅接受八位 RGBA 像素。');
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;   // 位深
  ihdr[9] = 6;   // 颜色类型：真彩色 + alpha
  ihdr[10] = 0;  // 压缩
  ihdr[11] = 0;  // 滤波
  ihdr[12] = 0;  // 非隔行
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // 每行滤波器类型 0（None）
    Buffer.from(data.buffer, data.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const COLOR_CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function unfilter(raw, width, channels) {
  const stride = width * channels;
  const out = Buffer.alloc(raw.length);
  let prev = Buffer.alloc(stride);
  for (let row = 0; row < raw.length / (stride + 1); row++) {
    const filter = raw[row * (stride + 1)];
    const line = raw.subarray(row * (stride + 1) + 1, row * (stride + 1) + 1 + stride);
    const cur = Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const x = line[i];
      const a = i >= channels ? cur[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      cur[i] = (x + (filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : filter === 4 ? paeth(a, b, c) : 0)) & 255;
    }
    cur.copy(out, row * stride);
    prev = cur;
  }
  return out;
}

// 返回 { width, height, data: Uint8ClampedArray(RGBA) }
export function decodePng(buffer) {
  const input = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (!input.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('不是有效的 PNG 文件。');
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let interlace = 0;
  let palette = null;
  let transparency = null;
  const idat = [];
  while (offset < input.length) {
    const length = input.readUInt32BE(offset);
    const type = input.toString('ascii', offset + 4, offset + 8);
    const body = input.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      bitDepth = body[8];
      colorType = body[9];
      interlace = body[12];
    } else if (type === 'PLTE') {
      palette = body;
    } else if (type === 'tRNS') {
      transparency = body;
    } else if (type === 'IDAT') {
      idat.push(body);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  if (interlace !== 0) throw new Error('不支持 Adam7 隔行 PNG。');
  if (bitDepth !== 8) throw new Error('仅支持八位 PNG。');
  const channels = COLOR_CHANNELS[colorType];
  if (!channels) throw new Error(`不支持的 PNG 颜色类型 ${colorType}。`);
  const inflated = inflateSync(Buffer.concat(idat));
  const pixels = unfilter(inflated, width, channels);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const src = i * channels;
    const dst = i * 4;
    if (colorType === 0) {
      const v = pixels[src];
      data.set([v, v, v, transparency ? transparency[0] : 255], dst);
    } else if (colorType === 2) {
      data.set([pixels[src], pixels[src + 1], pixels[src + 2], transparency ? (transparency[i * 2] << 8 | transparency[i * 2 + 1]) : 255], dst);
    } else if (colorType === 3) {
      const index = pixels[src];
      const p = index * 3;
      data.set([palette[p], palette[p + 1], palette[p + 2], transparency ? transparency[index] ?? 255 : 255], dst);
    } else if (colorType === 4) {
      data.set([pixels[src], pixels[src], pixels[src], pixels[src + 1]], dst);
    } else {
      data.set([pixels[src], pixels[src + 1], pixels[src + 2], pixels[src + 3]], dst);
    }
  }
  return { width, height, data };
}
