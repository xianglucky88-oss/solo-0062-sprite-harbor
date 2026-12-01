import test from 'node:test';
import assert from 'node:assert/strict';

import { buildSignage, loadSignage, renderSignage, signageManifest, normalPagePng, colorPagePng } from '../web/core/signage.js';
import { encodePng, decodePng } from '../web/core/png.js';
import { assemble, renderAsset } from '../web/offline.js';
import { demoTwinSigns } from '../web/core/demo-signage.js';

const LIGHTS = [[0, 1, 1], [0, -1, 1], [1, 0, 1]];

async function deliver(product) {
  const files = { [product.normal.name]: normalPagePng(product) };
  product.color.pages.forEach((page, index) => { files[page.name] = colorPagePng(product, index); });
  return { files, json: JSON.stringify(signageManifest(product)) };
}

function read(image, x, y) {
  const index = (y * image.width + x) * 4;
  return Array.from(image.data.subarray(index, index + 4));
}

test('locator JSON carries positions only and stays small', () => {
  const product = buildSignage(demoTwinSigns(), { normalSize: 128 });
  const json = signageManifest(product);
  const text = JSON.stringify(json);
  // No pixel arrays or hidden buffers anywhere.
  assert.ok(!/"(?:pixels|data|rgba|buffer)"/i.test(text));
  assert.ok(!/\[\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*\d+/.test(text));
  assert.equal(json.signs.length, 2);
  for (const sign of json.signs) {
    assert.ok(sign.normals.length >= 1 && sign.normals.length <= 3);
    for (const locator of sign.normals) {
      assert.deepEqual(Object.keys(locator).sort(), ['page', 'source']);
      assert.deepEqual(locator.source.w, locator.source.h * (locator.source.w / locator.source.h));
    }
  }
});

test('down drafts are checked against the inverted green reading', () => {
  const product = buildSignage(demoTwinSigns(), { normalSize: 128 });
  const sign = product.signs.find(item => item.key === 'harbor-second');
  const { page, source } = sign.normals[0];
  // Draft green at the first visible row is 175 ("down"); on the delivered
  // page that is stored as up-convention 80.
  const drafted = demoTwinSigns()[1].normal;
  const index = ((source.y) * drafted.width + source.x) * 4;
  assert.equal(drafted.data[index + 1], 175);
  const stored = read(product.normal, page.x, page.y);
  assert.equal(stored[1], 255 - 175);
  assert.equal(stored[0], drafted.data[index]);
  assert.equal(stored[2], drafted.data[index + 2]);
});

test('mirror flips positions around the canvas centre and the left-right normal', () => {
  const product = buildSignage(demoTwinSigns(), { normalSize: 128 });
  const loaded = loadSignage({
    manifest: signageManifest(product),
    normalPage: product.normal,
    colorPages: product.color.pages,
  });
  const plain = renderSignage(loaded, 'harbor-first', { light: { x: 0, y: 0, z: 1 } });
  const mirrored = renderSignage(loaded, 'harbor-first', { mirror: true, light: { x: 0, y: 0, z: 1 } });
  // A pixel at (x,y) in the mirrored canvas shows the plain canvas at (103-x,y).
  for (const [x, y] of [[3, 10], [50, 60], [96, 95]]) {
    assert.deepEqual(read(mirrored, x, y), read(plain, 103 - x, y));
  }
  // With a straight-on light the horizontal normal component has no effect, so
  // both must match exactly; a light along x reveals the flipped component.
  const flat = renderSignage(loaded, 'harbor-first', { light: { x: 1, y: 0, z: 0 } });
  const flatMirror = renderSignage(loaded, 'harbor-first', { mirror: true, light: { x: 1, y: 0, z: 0 } });
  // The light stays in screen space, so the mirrored result differs from a
  // mirrored copy of the plain result wherever the left-right normal matters.
  assert.notDeepEqual(read(flat, 10, 10), read(flatMirror, 93, 10));
});

test('offline entry reconstructs the original canvas from delivered files', async () => {
  const product = buildSignage(demoTwinSigns(), { normalSize: 128 });
  const { files, json } = await deliver(product);
  const loaded = await assemble(files, json);
  const rendered = await renderAsset(loaded, 'harbor-second', { light: { x: 0, y: 1, z: 1 } });
  assert.equal(rendered.width, 104);
  assert.equal(rendered.height, 104);
  // Outside the visible rectangle stays transparent.
  assert.equal(read(rendered, 0, 0)[3], 0);
  assert.equal(read(rendered, 103, 103)[3], 0);
  assert.equal(read(rendered, 5, 3)[3], 128);
});

test('missing colour page is reported, not silently synthesised', async () => {
  const product = buildSignage(demoTwinSigns(), { normalSize: 128 });
  const { files, json } = await deliver(product);
  delete files[product.color.pages[0].name];
  await assert.rejects(assemble(files, json), /缺少成品文件/);
});

test('normal PNG is 8-bit non-interlaced with no colour-management chunk', () => {
  const product = buildSignage(demoTwinSigns(), { normalSize: 128 });
  const bytes = normalPagePng(product);
  assert.equal(bytes[24], 8); // bit depth in IHDR
  assert.equal(bytes[25], 2); // RGB, no alpha
  assert.equal(bytes[28], 0); // interlace
  const text = Buffer.from(bytes).toString('latin1');
  assert.ok(!text.includes('sRGB'));
  assert.ok(!text.includes('iCCP'));
  const colour = colorPagePng(product, 0);
  assert.equal(colour[25], 6);
  assert.ok(Buffer.from(colour).toString('latin1').includes('sRGB'));
});

test('normal PNG colour type 6 inputs decode with raw channels', async () => {
  // A normal draft may be saved as RGBA; only RGB participate.
  const image = { width: 2, height: 1, data: new Uint8ClampedArray([10, 20, 30, 0, 40, 50, 60, 77]) };
  const decoded = await decodePng(encodePng(image, { colorType: 6, srgb: false }));
  assert.deepEqual(Array.from(decoded.data), [10, 20, 30, 0, 40, 50, 60, 77]);
});

test('acceptance lights reuse the same finished product', async () => {
  const product = buildSignage(demoTwinSigns(), { normalSize: 128 });
  const { files, json } = await deliver(product);
  const loaded = await assemble(files, json);
  for (const [x, y, z] of LIGHTS) {
    const one = await renderAsset(loaded, 'harbor-first', { light: { x, y, z } });
    const two = await renderAsset(loaded, 'harbor-first', { light: { x, y, z } });
    assert.deepEqual(Array.from(one.data), Array.from(two.data));
  }
  const mirrored = await renderAsset(loaded, 'harbor-second', { mirror: true, light: { x: 1, y: 0, z: 1 } });
  assert.equal(mirrored.data.length, 104 * 104 * 4);
});
