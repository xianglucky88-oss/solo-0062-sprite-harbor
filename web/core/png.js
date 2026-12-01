// Minimal PNG reader/writer for 8-bit non-interlaced RGBA images.
//
// The browser canvas path cannot be used for colour-preserving delivery: it
// reinterprets wide-gamut pixels and never writes the source colour
// declaration.  This module keeps the raw straight-alpha bytes and reads or
// writes the sRGB / cICP chunks itself.

const SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[n] = value >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let value = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    value = CRC_TABLE[(value ^ bytes[index]) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function concat(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

function readUint32(bytes, offset) {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function writeUint32(bytes, offset, value) {
  bytes[offset] = (value >>> 24) & 0xff;
  bytes[offset + 1] = (value >>> 16) & 0xff;
  bytes[offset + 2] = (value >>> 8) & 0xff;
  bytes[offset + 3] = value & 0xff;
}

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  writeUint32(out, 0, data.length);
  for (let index = 0; index < 4; index += 1) out[4 + index] = type.charCodeAt(index);
  out.set(data, 8);
  writeUint32(out, 8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

async function transform(bytes, stream) {
  const source = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(source).arrayBuffer());
}

function inflate(bytes) {
  return transform(bytes, new DecompressionStream('deflate'));
}

function deflate(bytes) {
  return transform(bytes, new CompressionStream('deflate'));
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function unfilter(raw, width, height) {
  const stride = width * 4;
  const rowLength = stride + 1;
  if (raw.length !== rowLength * height) throw new Error('PNG 像素数据长度不正确。');
  const out = new Uint8ClampedArray(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * rowLength];
    const from = y * rowLength + 1;
    const to = y * stride;
    const previous = to - stride;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[from + x];
      const left = x >= 4 ? out[to + x - 4] : 0;
      const up = y > 0 ? out[previous + x] : 0;
      const upLeft = y > 0 && x >= 4 ? out[previous + x - 4] : 0;
      let restored;
      switch (filter) {
        case 0: restored = value; break;
        case 1: restored = value + left; break;
        case 2: restored = value + up; break;
        case 3: restored = value + ((left + up) >> 1); break;
        case 4: restored = value + paeth(left, up, upLeft); break;
        default: throw new Error(`PNG 使用了未知的行过滤器 ${filter}。`);
      }
      out[to + x] = restored & 0xff;
    }
  }
  return out;
}

// Reads the colour declaration.  Only a lone sRGB chunk or a standard
// full-range Display P3 cICP block is a supported *declaration*; anything else
// yields colourSpace: null so the caller can decide whether that matters.
function readDeclaration({ hasSrgb, cicp, hasIccp }) {
  if (hasIccp) return { colorSpace: null, declaration: 'iCCP', unsupported: '使用 iCCP 配置文件声明色彩空间不受支持，请改用 sRGB 或 cICP 块。' };
  if (hasSrgb && cicp) return { colorSpace: null, declaration: null, unsupported: '同时带有 sRGB 与 cICP 声明，色彩空间不明确。' };
  if (hasSrgb) return { colorSpace: 'srgb', declaration: 'sRGB' };
  if (cicp) {
    const full = cicp.primaries === 12 && cicp.transfer === 13 && cicp.matrix === 0 && cicp.fullRange === 1;
    return full
      ? { colorSpace: 'p3', declaration: 'cICP' }
      : { colorSpace: null, declaration: 'cICP', unsupported: 'cICP 块不是标准全范围 Display P3（primaries 12、transfer 13、matrix 0、full range）。' };
  }
  return { colorSpace: null, declaration: 'none' };
}

export async function decodePng(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 8 || SIGNATURE.some((value, index) => bytes[index] !== value)) {
    throw new Error('不是有效的 PNG 文件。');
  }
  let offset = 8;
  let header = null;
  let hasSrgb = false;
  let hasIccp = false;
  let cicp = null;
  const idat = [];
  let ended = false;
  while (offset + 12 <= bytes.length) {
    const length = readUint32(bytes, offset);
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const start = offset + 8;
    if (start + length + 4 > bytes.length) throw new Error('PNG 数据被截断。');
    const data = bytes.subarray(start, start + length);
    const expected = readUint32(bytes, start + length);
    if (crc32(bytes.subarray(offset + 4, start + length)) !== expected) throw new Error(`PNG 的 ${type} 块校验失败。`);
    if (type === 'IHDR') {
      header = {
        width: readUint32(data, 0),
        height: readUint32(data, 4),
        bitDepth: data[8],
        colorType: data[9],
        compression: data[10],
        filter: data[11],
        interlace: data[12],
      };
    } else if (type === 'sRGB') {
      hasSrgb = true;
    } else if (type === 'iCCP') {
      hasIccp = true;
    } else if (type === 'cICP') {
      if (data.length !== 4) throw new Error('cICP 块长度不正确。');
      cicp = { primaries: data[0], transfer: data[1], matrix: data[2], fullRange: data[3] };
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      ended = true;
      break;
    }
    offset = start + length + 4;
  }
  if (!ended || !header) throw new Error('PNG 缺少必要的块。');
  if (header.width < 1 || header.height < 1 || header.width > 4096 || header.height > 4096) {
    throw new Error('PNG 尺寸超出可处理范围。');
  }
  if (header.bitDepth !== 8 || header.colorType !== 6) throw new Error('仅支持八位 RGBA PNG。');
  if (header.compression !== 0 || header.filter !== 0) throw new Error('PNG 使用了不受支持的压缩或过滤方式。');
  if (header.interlace !== 0) throw new Error('仅支持非隔行 PNG。');
  if (!idat.length) throw new Error('PNG 缺少像素数据。');
  const raw = await inflate(concat(idat));
  const data = unfilter(raw, header.width, header.height);
  const declaration = readDeclaration({ hasSrgb, cicp, hasIccp });
  return {
    width: header.width,
    height: header.height,
    data,
    colorSpace: declaration.colorSpace,
    declaration: declaration.declaration,
    unsupported: declaration.unsupported ?? null,
  };
}

export async function encodePng({ width, height, data }, colorSpace) {
  if (colorSpace !== 'srgb' && colorSpace !== 'p3') throw new Error('成品页需要明确的 sRGB 或 Display P3 声明。');
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new Error('成品页尺寸无效。');
  if (data.length !== width * height * 4) throw new Error('成品页像素数据长度不正确。');
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (stride + 1);
    raw[row] = 0;
    raw.set(data.subarray(y * stride, (y + 1) * stride), row + 1);
  }
  const header = new Uint8Array(13);
  writeUint32(header, 0, width);
  writeUint32(header, 4, height);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;
  const declaration = colorSpace === 'srgb'
    ? chunk('sRGB', Uint8Array.of(0))
    : chunk('cICP', Uint8Array.of(12, 13, 0, 1));
  const compressed = await deflate(raw);
  return concat([
    SIGNATURE,
    chunk('IHDR', header),
    declaration,
    chunk('IDAT', compressed),
    chunk('IEND', new Uint8Array(0)),
  ]);
}
