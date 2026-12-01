// Run with: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { encodePng, decodePng } from '../web/core/png.js';
import { buildSignage, loadSignage, renderSignage, signageManifest, normalPagePng, colorPagePng } from '../web/core/signage.js';
import { assemble, renderAsset } from '../web/offline.js';
import { shadeSrgb } from '../web/core/srgb.js';
import { normalFromBytes, lambertFactor, unitLight } from '../web/core/normal-map.js';
import { atlasSettings } from '../web/core/settings.js';

const ACCEPT_LIGHTS = [[0, 1, 1], [0, -1, 1], [1, 0, 1]];

// Two 104×104 signs, each with a 96×96 visible rectangle offset inside.
function fixture({ secondBlue = 224, secondAlpha = 0 } = {}) {
  const make = (offset) => ({ width: 104, height: 104, data: new Uint8ClampedArray(104 * 104 * 4) });
  const signOneColor = make();
  const signTwoColor = make();
  fillRect(signOneColor, 1, 2, 96, 96, [160, 128, 96, 128]);
  fillRect(signTwoColor, 5, 3, 96, 96, [112, 168, 200, 128]);

  const signOneNormal = make();
  const signTwoNormal = make();
  // Sign one: up convention, green 80 for every visible pixel.
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
    setPixel(signOneNormal, 1 + x, 2 + y, [64 + x, 80 + y, 224, 0]);
  }
  // Sign two: down convention, green 175 - y, blue configurable, alpha all zero.
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
    setPixel(signTwoNormal, 5 + x, 3 + y, [96 + x, 175 - y, secondBlue, secondAlpha]);
  }
  return [
    { name: 'sign-one', color: signOneColor, normal: signOneNormal, green: 'up' },
    { name: 'sign-two', color: signTwoColor, normal: signTwoNormal, green: 'down' },
  ];
}

function fillRect(image, x0, y0, w, h, [r, g, b, a]) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) setPixel(image, x, y, [r, g, b, a]);
}

function setPixel(image, x, y, rgba) {
  const index = (y * image.width + x) * 4;
  image.data[index] = rgba[0]; image.data[index + 1] = rgba[1];
  image.data[index + 2] = rgba[2]; image.data[index + 3] = rgba[3];
}

function getPixel(image, x, y) {
  const index = (y * image.width + x) * 4;
  return Array.from(image.data.subarray(index, index + 4));
}

function expected(colour, x, y, sign, light, mirror) {
  const sourceX = mirror ? sign.sourceWidth - 1 - x : x;
  const normal = sign.normalAt(sourceX, y);
  const effective = mirror ? { x: -normal.x, y: normal.y, z: normal.z } : normal;
  return [...shadeSrgb(colour[0], colour[1], colour[2], lambertFactor(effective, unitLight({ x: light[0], y: light[1], z: light[2] }))), 128];
}

// Expected normals straight from the draft artwork measurements.
const expectations = {
  'sign-one': {
    sourceWidth: 104,
    colour: [160, 128, 96],
    normalAt: (x, y) => normalFromBytes(64 + (x - 1), 80 + (y - 2), 224, 'up'),
  },
  'sign-two': {
    sourceWidth: 104,
    colour: [112, 168, 200],
    normalAt: (x, y) => normalFromBytes(96 + (x - 5), 175 - (y - 3), 224, 'down'),
  },
};

// Delivered files end up in memory exactly as a consumer would fetch them.
async function deliver(product) {
  const files = {};
  files[product.normal.name] = normalPagePng(product);
  for (const [index, page] of product.color.pages.entries()) files[page.name] = colorPagePng(product, index);
  const json = JSON.stringify(signageManifest(product));
  return { files, json };
}

function checkRendered(label, rendered, signKey, light, mirror) {
  const sign = expectations[signKey];
  let worst = 0;
  for (let y = 0; y < 104; y++) for (let x = 0; x < 104; x++) {
    const sourceX = mirror ? 103 - x : x;
    const visible = signKey === 'sign-one'
      ? sourceX >= 1 && sourceX < 97 && y >= 2 && y < 98
      : sourceX >= 5 && sourceX < 101 && y >= 3 && y < 99;
    const alpha = getPixel(rendered, x, y)[3];
    if (!visible) { assert.equal(alpha, 0, `${label} ${signKey} (${x},${y}) 应为透明`); continue; }
    assert.equal(alpha, 128, `${label} ${signKey} (${x},${y}) Alpha 应为 128`);
    const want = expected(sign.colour, x, y, sign, light, mirror);
    const got = getPixel(rendered, x, y);
    for (let channel = 0; channel < 3; channel++) {
      worst = Math.max(worst, Math.abs(want[channel] - got[channel]));
      assert.ok(Math.abs(want[channel] - got[channel]) <= 2,
        `${label} ${signKey} (${x},${y}) 通道 ${channel} 误差 ${Math.abs(want[channel] - got[channel])}`);
    }
  }
  return worst;
}

test('acceptance: two signs deliver within budget and light correctly', async () => {
  const product = buildSignage(fixture(), { normalSize: 128, atlas: atlasSettings(256, 2) });
  // Normal page space: one 128×128 page only.
  assert.equal(product.normal.width, 128);
  assert.equal(product.normal.height, 128);

  // Each sign has at most three locators; every visible pixel is covered.
  for (const sign of product.signs) {
    assert.ok(sign.normals.length >= 1 && sign.normals.length <= 3);
  }
  // Acceptance rectangle: 96×96 mapped onto an equal-size page rectangle.
  for (const sign of product.signs) {
    let covered = 0;
    for (const { source, page } of sign.normals) {
      assert.equal(source.w, page.w ?? source.w);
      assert.equal(source.h, page.h ?? source.h);
      covered += source.w * source.h;
    }
    assert.ok(covered >= 96 * 96);
  }

  const { files, json } = await deliver(product);
  // The normal PNG is 8-bit non-interlaced; its alpha channel is not used.
  const decodedNormal = await decodePng(files[product.normal.name]);
  assert.equal(decodedNormal.width, 128);

  const loaded = await assemble(files, json);
  // Locator JSON has no pixel payload at all.
  assert.ok(!/\[\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\]/.test(json));
  assert.equal(JSON.parse(json).signs.length, 2);

  const first = await renderAsset(loaded, 'sign-one', { light: { x: 0, y: 1, z: 1 } });
  checkRendered('sign-one', first, 'sign-one', ACCEPT_LIGHTS[0], false);

  for (let index = 0; index < ACCEPT_LIGHTS.length - 1; index++) {
    for (const key of ['sign-one', 'sign-two']) {
      const light = ACCEPT_LIGHTS[index];
      const rendered = await renderAsset(loaded, key, { light: { x: light[0], y: light[1], z: light[2] } });
      checkRendered(`灯 ${light}`, rendered, key, light, false);
    }
  }
  // Last light direction, plus mirroring for the final group.
  const mirrorLight = ACCEPT_LIGHTS[2];
  for (const key of ['sign-one', 'sign-two']) {
    const rendered = await renderAsset(loaded, key, { mirror: true, light: { x: mirrorLight[0], y: mirrorLight[1], z: mirrorLight[2] } });
    checkRendered('镜像', rendered, key, mirrorLight, true);
  }
  // Switching light and mirror reuses the same finished files.
  const again = await renderAsset(loaded, 'sign-one', { light: { x: 0, y: 1, z: 1 } });
  checkRendered('复渲染', again, 'sign-one', ACCEPT_LIGHTS[0], false);
});

test('normal page stores upright green and down drafts check inverted', () => {
  const product = buildSignage(fixture(), { normalSize: 128 });
  const signTwo = product.signs.find(sign => sign.key === 'sign-two');
  const { page } = signTwo.normals[0];
  // Draft green at the first visible row is 175 ("down") for both ends of the
  // row, so the delivered up-convention page stores 255 − 175 = 80.
  assert.equal(getPixel(product.normal, page.x, page.y)[1], 80);
  assert.equal(getPixel(product.normal, page.x + 95, page.y)[1], 80);
  // The last visible row has draft green 175 - 95 = 80, stored as 175.
  assert.equal(getPixel(product.normal, page.x, page.y + 95)[1], 175);
});

test('blue change on the second sign alone breaks the single-page budget', () => {
  const original = buildSignage(fixture(), { normalSize: 128 });
  const changed = () => buildSignage(fixture({ secondBlue: 225 }), { normalSize: 128 });
  // Sanity: the two normal slices share no readings, so each takes its own slot.
  assert.notEqual(original.signs[0].normals[0].page.x, original.signs[1].normals[0].page.x);
  assert.throws(changed, /单页法线预算内无法交付/);
});

test('shared equal-size trimming lets multiple signs reuse one normal slice', () => {
  const signs = fixture();
  const clone = { ...signs[0], name: 'sign-one-copy' };
  clone.color = { ...signs[0].color };
  clone.normal = { ...signs[0].normal };
  const product = buildSignage([signs[0], clone], { normalSize: 128 });
  const [a, b] = product.signs.map(sign => sign.normals[0].page);
  assert.deepEqual(a, b);
  assert.equal(product.normal.width, 128);
});

test('png round-trip preserves exact normal readings', async () => {
  const product = buildSignage(fixture(), { normalSize: 128 });
  const decoded = await decodePng(normalPagePng(product));
  assert.equal(decoded.width, product.normal.width);
  for (let index = 0; index < product.normal.data.length; index += 4) {
    assert.equal(decoded.data[index], product.normal.data[index]);
    assert.equal(decoded.data[index + 1], product.normal.data[index + 1]);
    assert.equal(decoded.data[index + 2], product.normal.data[index + 2]);
  }
  assert.equal(decoded.colorType, 2);
});

test('colour pages round-trip through PNG', async () => {
  const product = buildSignage(fixture(), { normalSize: 128, atlas: atlasSettings(256, 2) });
  for (let index = 0; index < product.color.pages.length; index++) {
    const decoded = await decodePng(colorPagePng(product, index));
    assert.equal(decoded.colorType, 6);
    assert.deepEqual(Array.from(decoded.data), Array.from(product.color.pages[index].data));
  }
});

test('fully transparent signs need no normal locator and no budget', () => {
  const [first] = fixture();
  const blank = { width: 104, height: 104, data: new Uint8ClampedArray(104 * 104 * 4) };
  const product = buildSignage([first, { name: 'blank', color: blank, normal: blank, green: 'up' }], { normalSize: 128 });
  const sign = product.signs.find(item => item.key === 'blank');
  assert.deepEqual(sign.normals, []);
  assert.equal(sign.color.empty, true);
  const rendered = renderSignage(product, 'blank', { light: { x: 0, y: 1, z: 1 } });
  assert.ok(rendered.data.every((value, index) => index % 4 !== 3 || value === 0));
});
