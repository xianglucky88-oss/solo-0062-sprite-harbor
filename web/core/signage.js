import { alphaBounds } from './alpha-bounds.js';
import { assetKey } from './keys.js';
import { pack } from './pack.js';
import { paintPage } from './paint.js';
import { atlasSettings } from './settings.js';
import { pageName } from './page-name.js';
import { buildNormalPage } from './normal-page.js';
import { encodePng } from './png.js';
import { shadeSrgb } from './srgb.js';
import { normalFromBytes, lambertFactor, mirrorNormal, unitLight, normalConvention } from './normal-map.js';

export const NORMAL_PAGE_NAME = 'signage-normal.png';

function validateImage(image, label) {
  if (!image || !Number.isInteger(image.width) || !Number.isInteger(image.height)) {
    throw new Error(`${label}缺少有效的画布尺寸。`);
  }
  if (image.width < 1 || image.height < 1 || image.width > 1024 || image.height > 1024) {
    throw new Error(`${label}的画布必须在 1×1 到 1024×1024 之间。`);
  }
  if (!image.data || image.data.length !== image.width * image.height * 4) {
    throw new Error(`${label}的像素缓冲区与画布尺寸不一致。`);
  }
}

// Validates a colour/normal pair: both are 8-bit RGBA buffers on the same
// canvas. Normal alpha and colour description never take part in the reading.
export function validateSignagePair({ name, color, normal, green = 'up' }) {
  const key = assetKey(name);
  const convention = normalConvention(green);
  validateImage(color, `${key} 的颜色稿`);
  validateImage(normal, `${key} 的法线稿`);
  if (color.width !== normal.width || color.height !== normal.height) {
    throw new Error(`${key} 的颜色稿与法线稿画布尺寸不一致。`);
  }
  return { key, color, normal, convention };
}

export function buildSignage(signs, options = {}) {
  const normalSize = options.normalSize ?? 128;
  if (!Number.isInteger(normalSize) || normalSize < 1 || normalSize > 1024) {
    throw new Error('法线页尺寸无效。');
  }
  if (!Array.isArray(signs) || !signs.length) throw new Error('请提供至少一张招牌。');

  const pairs = signs.map(validateSignagePair);
  const seen = new Set();
  for (const pair of pairs) {
    if (seen.has(pair.key)) throw new Error(`招牌名重复：${pair.key}`);
    seen.add(pair.key);
    // A fully transparent sign has no visible pixels, so it needs no normal
    // locator and must not consume page budget.
    pair.bounds = alphaBounds(pair.color);
  }

  const packed = pack(pairs.map(({ key, color }) => ({ ...color, name: key })), options.atlas ?? atlasSettings(256, 2));
  const entryByKey = new Map(packed.entries.map(entry => [entry.key, entry]));
  const normalPage = buildNormalPage(pairs, normalSize);

  const product = {
    kind: 'signage',
    version: 1,
    normal: {
      name: NORMAL_PAGE_NAME,
      width: normalPage.width,
      height: normalPage.height,
      colorType: 2,
      data: normalPage.data,
    },
    color: {
      size: packed.size,
      bleed: packed.bleed,
      pages: Array.from({ length: packed.pages }, (_, index) => ({
        name: pageName(index),
        ...paintPage(packed, index),
      })),
    },
    signs: pairs.map(pair => {
      const entry = entryByKey.get(pair.key);
      return {
        key: pair.key,
        source: { w: pair.color.width, h: pair.color.height },
        color: {
          page: entry.page,
          frame: { x: entry.frame.x, y: entry.frame.y, w: entry.frame.w, h: entry.frame.h },
          trim: { x: entry.rect.x, y: entry.rect.y, w: entry.rect.w, h: entry.rect.h },
          empty: entry.empty,
        },
        normals: normalPage.locators.filter(locator => locator.key === pair.key)
          .map(({ source, page }) => ({ source, page })),
      };
    }),
  };
  return product;
}

// The delivered locator sheet contains positions only: image names, frames and
// equal-size rectangles. Pixel buffers are never serialised.
export function signageManifest(product) {
  return {
    version: 1,
    kind: 'signage',
    normal: {
      page: product.normal.name,
      size: product.normal.width,
    },
    color: {
      size: product.color.size,
      bleed: product.color.bleed,
      pages: product.color.pages.map(page => page.name),
    },
    signs: product.signs.map(({ key, source, color, normals }) => ({
      key,
      source: { w: source.w, h: source.h },
      color: {
        page: color.page,
        frame: { x: color.frame.x, y: color.frame.y, w: color.frame.w, h: color.frame.h },
        trim: { x: color.trim.x, y: color.trim.y, w: color.trim.w, h: color.trim.h },
        empty: color.empty,
      },
      normals: normals.map(({ source: rect, page }) => ({
        source: { x: rect.x, y: rect.y, w: rect.w, h: rect.h },
        page: { x: page.x, y: page.y },
      })),
    })),
  };
}

// Rebuilds an in-memory product from the delivered files. `colorPages` may be
// an array in manifest order or a map keyed by file name.
export function loadSignage({ manifest, normalPage, colorPages }) {
  if (!manifest || manifest.kind !== 'signage' || !Array.isArray(manifest.signs)) {
    throw new Error('定位 JSON 不是招牌成品。');
  }
  validateImage(normalPage, '法线页');
  if (normalPage.width !== manifest.normal.size || normalPage.height !== manifest.normal.size) {
    throw new Error('法线页尺寸与定位 JSON 不符。');
  }
  const lookup = name => {
    if (Array.isArray(colorPages)) return colorPages[manifest.color.pages.indexOf(name)];
    return colorPages && colorPages[name];
  };
  const pages = manifest.color.pages.map((name, index) => {
    const image = lookup(name);
    if (!image) throw new Error(`缺少颜色页：${name}`);
    validateImage(image, `颜色页 ${name}`);
    return { name, ...image };
  });
  return {
    kind: 'signage',
    version: manifest.version,
    normal: { name: manifest.normal.page, colorType: 2, ...normalPage },
    color: { size: manifest.color.size, bleed: manifest.color.bleed, pages },
    signs: manifest.signs.map(sign => ({
      key: sign.key,
      source: { ...sign.source },
      color: {
        page: sign.color.page,
        frame: { ...sign.color.frame },
        trim: { ...sign.color.trim },
        empty: !!sign.color.empty,
      },
      normals: sign.normals.map(({ source, page }) => ({ source: { ...source }, page: { ...page } })),
    })),
  };
}

// RGB output: alpha is not part of a reading, so it is not written at all and
// no colour-management chunk is emitted either.
export function normalPagePng(product) {
  return encodePng(product.normal, { colorType: 2, srgb: false });
}

export function colorPagePng(product, page) {
  const image = product.color.pages[page];
  if (!image) throw new Error('颜色页不存在。');
  return encodePng(image, { colorType: 6, srgb: true });
}

export { OrderBudgetError } from './normal-page.js';

function clamp(value, size) {
  return Math.max(0, Math.min(size - 1, value));
}

// Locators cover the original canvas, so a visible pixel always reads the
// normal authored for that same source position. Mirroring flips the normal's
// left-right component, not the position of the reading.
function locateNormal(sign, x, y) {
  for (const locator of sign.normals) {
    const { source, page } = locator;
    if (x >= source.x && x < source.x + source.w && y >= source.y && y < source.y + source.h) {
      return { x: page.x + (x - source.x), y: page.y + (y - source.y) };
    }
  }
  return null;
}

// Read-only offline entry point. Given a product (already loaded from the
// delivered pages and locator JSON) it reconstructs the original source canvas
// for one asset, applying the requested horizontal mirror and light direction.
export function renderSignage(product, key, { mirror = false, light } = {}) {
  if (!product || product.kind !== 'signage') throw new Error('缺少招牌成品。');
  const sign = product.signs.find(item => item.key === key);
  if (!sign) throw new Error(`成品中没有招牌：${key}`);
  const direction = unitLight(light);
  const { w: width, h: height } = sign.source;
  const out = new Uint8ClampedArray(width * height * 4);
  const page = product.color.pages[sign.color.page];
  if (!page) throw new Error('成品缺少颜色页。');

  const { trim, frame } = sign.color;
  const normalData = product.normal.data;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    // Destination pixel (x,y) shows source pixel (sx,y); the whole source
    // canvas is reconstructed, with transparency outside the visible area.
    const sx = mirror ? width - 1 - x : x;
    const destination = (y * width + x) * 4;
    if (sign.color.empty) continue;
    if (sx < trim.x || sx >= trim.x + trim.w || y < trim.y || y >= trim.y + trim.h) continue;

    const sampleX = frame.x + (sx - trim.x);
    const sampleY = frame.y + (y - trim.y);
    const source = (clamp(sampleY, page.height) * page.width + clamp(sampleX, page.width)) * 4;
    const alpha = page.data[source + 3];
    if (alpha === 0) continue;

    const slot = locateNormal(sign, sx, y);
    if (!slot) throw new Error(`招牌 ${key} 的可见像素缺少法线定位。`);
    const normalPixel = (slot.y * product.normal.width + slot.x) * 4;
    let normal = normalFromBytes(
      normalData[normalPixel],
      normalData[normalPixel + 1],
      normalData[normalPixel + 2],
      'up',
    );
    // The light stays in screen space; only the normal's left-right flips.
    if (mirror) normal = mirrorNormal(normal);
    const intensity = lambertFactor(normal, direction);

    const shaded = shadeSrgb(page.data[source], page.data[source + 1], page.data[source + 2], intensity);
    out[destination] = shaded[0];
    out[destination + 1] = shaded[1];
    out[destination + 2] = shaded[2];
    out[destination + 3] = alpha;
  }
  return { width, height, data: out };
}
