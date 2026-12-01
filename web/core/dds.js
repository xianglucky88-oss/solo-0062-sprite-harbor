import { encodeBlock, decodeBlock } from './bc1.js';

// Plain 2D DXT1 (four-character code "DXT1") with mipmap count 1.
const HEADER_BYTES = 128;
const BLOCK_BYTES = 8;

export function ddsSize(size) {
  const blocks = Math.ceil(size / 4);
  return HEADER_BYTES + blocks * blocks * BLOCK_BYTES;
}

// Encode a whole page.  `blocks` maps "bx,by" to the eight encoded bytes of
// an occupied block; every other block is written as transparent black.
export function encodeDds(size, blocks) {
  const bytes = new Uint8Array(ddsSize(size));
  const view = new DataView(bytes.buffer);
  const fourCC = value => {
    for (let i = 0; i < 4; i++) bytes[84 + i] = value.charCodeAt(i);
  };
  view.setUint32(0, 0x20534444, true);      // "DDS "
  view.setUint32(4, 124, true);             // dwSize
  const flags = 0x1 | 0x2 | 0x4 | 0x1000 | 0x80000; // caps | height | width | pixelformat | mipmapcount
  view.setUint32(8, flags, true);
  view.setUint32(12, size, true);           // dwHeight
  view.setUint32(16, size, true);           // dwWidth
  view.setUint32(20, Math.ceil(size / 4) * BLOCK_BYTES, true); // linear size of the top-level block row
  view.setUint32(24, 0, true);              // depth
  view.setUint32(28, 1, true);              // mip map count
  view.setUint32(76, 32, true);             // pixelformat dwSize
  view.setUint32(80, 0x4, true);            // DDPF_FOURCC
  fourCC('DXT1');
  view.setUint32(108, 0x1000, true);        // DDSCAPS_TEXTURE

  const width = Math.ceil(size / 4);
  for (const [key, block] of blocks) {
    const [bx, by] = key.split(',').map(Number);
    const offset = HEADER_BYTES + (by * width + bx) * BLOCK_BYTES;
    bytes.set(block, offset);
  }
  return bytes;
}

export function parseDds(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < HEADER_BYTES || view.getUint32(0, true) !== 0x20534444) throw new Error('不是 DDS 文件。');
  if (view.getUint32(84, true) !== 0x31545844) throw new Error('DDS 不是 DXT1 格式。'); // "1TXD"
  const height = view.getUint32(12, true), width = view.getUint32(16, true);
  const blocksWide = Math.ceil(width / 4), blocksHigh = Math.ceil(height / 4);
  const expected = HEADER_BYTES + blocksWide * blocksHigh * BLOCK_BYTES;
  if (bytes.length !== expected) throw new Error('DDS 数据长度与尺寸不符。');
  return { width, height, blocksWide, blocksHigh };
}

// Decode whatever bytes were actually delivered: validate the header, then
// expand each block back to RGBA.
export function decodeDds(bytes) {
  const { width, height, blocksWide, blocksHigh } = parseDds(bytes);
  const data = new Uint8Array(width * height * 4);
  for (let by = 0; by < blocksHigh; by++)
    for (let bx = 0; bx < blocksWide; bx++) {
      const offset = HEADER_BYTES + (by * blocksWide + bx) * BLOCK_BYTES;
      const block = bytes.subarray(offset, offset + BLOCK_BYTES);
      const pixels = decodeBlock(block);
      for (let py = 0; py < 4; py++)
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px, y = by * 4 + py;
          if (x >= width || y >= height) continue;
          const from = (py * 4 + px) * 4, to = (y * width + x) * 4;
          for (let c = 0; c < 4; c++) data[to + c] = pixels[from + c];
        }
    }
  return { width, height, data };
}

