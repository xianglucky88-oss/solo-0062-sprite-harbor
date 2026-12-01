// Accepts one completed colour-preserving delivery directory and checks it
// against the original PNGs, without importing the application's colour or
// PNG modules.  Chunk parsing, inflate and colour math are all re-derived here.
import { readFileSync } from 'node:fs';
import zlib from 'node:zlib';

const SRGB_TO_XYZ = [
  [0.41239079926595934, 0.357584339383878, 0.1804807884018343],
  [0.21263900587151027, 0.715168678767756, 0.07219231536073371],
  [0.01933081871559182, 0.11919477979462598, 0.9505321522496607],
];
const P3_TO_XYZ = [
  [0.4865709486482162, 0.26566769316909306, 0.1982172852343625],
  [0.2289745640697488, 0.6917385218365064, 0.079286914093745],
  [0, 0.04511338185890264, 1.043944368900976],
];
const mul = (m, v) => m.map(row => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
const decode = value => {
  const encoded = value / 255;
  return encoded <= 0.04045 ? encoded / 12.92 : Math.pow((encoded + 0.055) / 1.055, 2.4);
};
const XYZ_TOLERANCE = 0.005;

export function parsePng(bytes) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (signature.some((value, index) => bytes[index] !== value)) throw new Error('signature');
  let offset = 8, header = null, srgb = false, cicp = null, iccp = false;
  const idat = [];
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('latin1', offset + 4, offset + 8);
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    const crc = bytes.readUInt32BE(offset + 8 + length);
    if (crc !== (zlib.crc32(bytes.subarray(offset + 4, offset + 8 + length)) >>> 0)) {
      throw new Error(`crc ${type}`);
    }
    if (type === 'IHDR') {
      header = {
        width: data.readUInt32BE(0), height: data.readUInt32BE(4),
        bitDepth: data[8], colorType: data[9], interlace: data[12],
      };
    } else if (type === 'sRGB') srgb = true;
    else if (type === 'iCCP') iccp = true;
    else if (type === 'cICP') cicp = [...data];
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    offset += 12 + length;
  }
  if (!header || header.bitDepth !== 8 || header.colorType !== 6 || header.interlace !== 0) {
    throw new Error('not 8-bit non-interlaced RGBA');
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = header.width * 4;
  const data = new Uint8Array(stride * header.height);
  for (let y = 0; y < header.height; y += 1) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const value = raw[y * (stride + 1) + 1 + x];
      const left = x >= 4 ? data[y * stride + x - 4] : 0;
      const up = y > 0 ? data[(y - 1) * stride + x] : 0;
      const upLeft = y > 0 && x >= 4 ? data[(y - 1) * stride + x - 4] : 0;
      let restored;
      if (filter === 0) restored = value;
      else if (filter === 1) restored = value + left;
      else if (filter === 2) restored = value + up;
      else if (filter === 3) restored = value + ((left + up) >> 1);
      else {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upLeft);
        restored = value + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft);
      }
      data[y * stride + x] = restored & 0xff;
    }
  }
  let declaration = null;
  if (iccp) declaration = 'iCCP';
  else if (srgb && cicp) declaration = 'both';
  else if (srgb) declaration = 'sRGB';
  else if (cicp) {
    declaration = cicp[0] === 12 && cicp[1] === 13 && cicp[2] === 0 && cicp[3] === 1
      ? 'cICP' : `cICP(${cicp.join(',')})`;
  }
  return { ...header, data, declaration };
}

const spaceOf = declaration => (declaration === 'cICP' ? 'p3' : 'srgb');
const xyzOf = (rgba, space) => {
  const matrix = space === 'p3' ? P3_TO_XYZ : SRGB_TO_XYZ;
  return mul(matrix, [decode(rgba[0]), decode(rgba[1]), decode(rgba[2])]);
};
const xyzDistance = (a, b) => Math.max(...a.map((value, index) => Math.abs(value - b[index])));

function alphaBounds(image) {
  let left = image.width, top = image.height, right = -1, bottom = -1;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if (image.data[(y * image.width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

export function checkDelivery({ sourceDir, outDir, names }) {
  const failures = [];
  const fail = message => failures.push(message);
  const manifest = JSON.parse(readFileSync(`${outDir}/sprites.json`, 'utf8'));
  const declarations = manifest.pageDeclarations
    ?? manifest.pages.map(name => ({ name, declaration: null }));
  const pages = declarations.map(entry => parsePng(readFileSync(`${outDir}/${entry.name}`)));

  pages.forEach((page, index) => {
    const expected = declarations[index].declaration;
    if (expected && page.declaration !== expected) {
      fail(`page ${index} declares ${page.declaration}, manifest says ${expected}`);
    }
    if (page.declaration !== 'sRGB' && page.declaration !== 'cICP') {
      fail(`page ${index} declaration ${page.declaration} is not sRGB or standard P3 cICP`);
    }
    if (page.width !== manifest.size || page.height !== manifest.size) fail(`page ${index} is not ${manifest.size}²`);
  });
  if (pages.length > manifest.pageLimit) fail(`${pages.length} pages exceeds limit ${manifest.pageLimit}`);
  const p3Pages = pages.filter(page => page.declaration === 'cICP').length;
  if (p3Pages > manifest.p3Limit) fail(`${p3Pages} P3 pages exceeds limit ${manifest.p3Limit}`);

  const byName = new Map(manifest.sprites.map(sprite => [sprite.name ?? sprite.key, sprite]));
  const slots = [];
  for (const name of names) {
    const sprite = byName.get(name);
    if (!sprite) { fail(`missing sprite ${name}`); continue; }
    const source = parsePng(readFileSync(`${sourceDir}/${name}.png`));
    const page = pages[sprite.page];
    if (sprite.colorSpace !== spaceOf(page.declaration)) fail(`${name} colorSpace field disagrees with page`);
    const bounds = alphaBounds(source);
    if (JSON.stringify(sprite.trim) !== JSON.stringify(bounds ?? { x: 0, y: 0, w: 1, h: 1 })) {
      fail(`${name} trim ${JSON.stringify(sprite.trim)} != ${JSON.stringify(bounds)}`);
    }
    if (sprite.source.w !== source.width || sprite.source.h !== source.height) {
      fail(`${name} source size mismatch`);
    }
    slots.push({
      name,
      page: sprite.page,
      slot: {
        x: sprite.frame.x - manifest.bleed, y: sprite.frame.y - manifest.bleed,
        w: sprite.frame.w + 2 * manifest.bleed, h: sprite.frame.h + 2 * manifest.bleed,
      },
    });

    // Frame must be the trim rectangle exactly, and the canvas must round-trip.
    if (sprite.frame.w !== sprite.trim.w || sprite.frame.h !== sprite.trim.h) fail(`${name} frame is not the trim rect`);
    let worst = 0;
    for (let y = sprite.trim.y; y < sprite.trim.y + sprite.trim.h; y += 1) {
      for (let x = sprite.trim.x; x < sprite.trim.x + sprite.trim.w; x += 1) {
        const px = sprite.frame.x + (x - sprite.trim.x);
        const py = sprite.frame.y + (y - sprite.trim.y);
        const from = (y * source.width + x) * 4;
        const to = (py * page.width + px) * 4;
        if (page.data[to + 3] !== source.data[from + 3]) {
          fail(`${name} alpha ${x},${y}: ${page.data[to + 3]} vs ${source.data[from + 3]}`);
          continue;
        }
        if (source.data[from + 3] === 0) continue;
        const error = xyzDistance(
          xyzOf(source.data.subarray(from, from + 4), spaceOf(source.declaration)),
          xyzOf(page.data.subarray(to, to + 4), spaceOf(page.declaration)),
        );
        worst = Math.max(worst, error);
      }
    }
    if (worst > XYZ_TOLERANCE) fail(`${name} XYZ error ${worst.toFixed(5)}`);

    // Bleed ring: each pixel carries the colour of the nearest source edge.
    let ring = 0;
    for (let y = slots.at(-1).slot.y; y < slots.at(-1).slot.y + slots.at(-1).slot.h; y += 1) {
      for (let x = slots.at(-1).slot.x; x < slots.at(-1).slot.x + slots.at(-1).slot.w; x += 1) {
        if (x >= sprite.frame.x && x < sprite.frame.x + sprite.frame.w
          && y >= sprite.frame.y && y < sprite.frame.y + sprite.frame.h) continue;
        const fx = Math.min(sprite.frame.x + sprite.frame.w - 1, Math.max(sprite.frame.x, x));
        const fy = Math.min(sprite.frame.y + sprite.frame.h - 1, Math.max(sprite.frame.y, y));
        const sx = fx - sprite.frame.x + sprite.trim.x;
        const sy = fy - sprite.frame.y + sprite.trim.y;
        const to = (y * page.width + x) * 4;
        const from = (sy * source.width + sx) * 4;
        ring = Math.max(ring, xyzDistance(
          xyzOf(page.data.subarray(to, to + 4), spaceOf(page.declaration)),
          xyzOf(source.data.subarray(from, from + 4), spaceOf(source.declaration)),
        ));
      }
    }
    if (ring > XYZ_TOLERANCE) fail(`${name} bleed XYZ error ${ring.toFixed(5)}`);
  }

  // Expanded rectangles must not overlap, and every visible page pixel must
  // belong to a listed sprite.
  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      if (slots[i].page !== slots[j].page) continue;
      const a = slots[i].slot, b = slots[j].slot;
      const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (overlapX > 0 && overlapY > 0) fail(`overlap ${slots[i].name}/${slots[j].name}`);
    }
  }
  for (const [index, page] of pages.entries()) {
    const covered = new Uint8Array(page.width * page.height);
    for (const entry of slots.filter(entry => entry.page === index)) {
      for (let y = entry.slot.y; y < entry.slot.y + entry.slot.h; y += 1) {
        for (let x = entry.slot.x; x < entry.slot.x + entry.slot.w; x += 1) covered[y * page.width + x] = 1;
      }
    }
    for (let index2 = 0; index2 < covered.length; index2 += 1) {
      if (!covered[index2] && page.data[index2 * 4 + 3] !== 0) fail(`page ${index} has a stray visible pixel`);
    }
  }
  return failures;
}
