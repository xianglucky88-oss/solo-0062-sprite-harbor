// Offline, read-only drawing entry point for delivered signage products.
// It consumes only the finished normal page, the colour pages and the locator
// JSON; it never re-reads the original colour/normal artwork. Works in the
// browser and in Node (8-bit non-interlaced PNG in, RGBA PNG out).

import { decodePng, encodePng } from './core/png.js';
import { buildSignage, loadSignage, renderSignage, signageManifest, normalPagePng } from './core/signage.js';

export async function assemble(fileMap, manifestJson) {
  const manifest = typeof manifestJson === 'string' ? JSON.parse(manifestJson) : manifestJson;
  const decode = async name => {
    const bytes = fileMap[name];
    if (!bytes) throw new Error(`缺少成品文件：${name}`);
    return decodePng(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  };
  return loadSignage({
    manifest,
    normalPage: await decode(manifest.normal.page),
    colorPages: await Promise.all(manifest.color.pages.map(decode)),
  });
}

export async function renderAsset(product, key, { mirror = false, light }) {
  return renderSignage(product, key, { mirror, light: light ?? { x: 0, y: 1, z: 1 } });
}

export async function renderAssetPng(product, key, options) {
  const image = renderSignage(product, key, { mirror: options?.mirror, light: options?.light });
  return encodePng(image, { colorType: 6, srgb: true });
}

export { buildSignage, loadSignage, renderSignage, signageManifest, normalPagePng };
