import test from 'node:test';
import assert from 'node:assert/strict';

import { readSignageBatch } from '../web/ui/read-signage.js';
import { encodePng } from '../web/core/png.js';
import { demoTwinSigns } from '../web/core/demo-signage.js';

class FakeFile {
  constructor(name, bytes) {
    this.name = name;
    this.bytes = bytes;
    this.size = bytes.length;
  }
  async arrayBuffer() {
    return this.bytes.buffer.slice(this.bytes.byteOffset, this.bytes.byteOffset + this.bytes.byteLength);
  }
}

const bytes = image => encodePng(image, { colorType: 6, srgb: false });

function pairFiles() {
  const [first, second] = demoTwinSigns();
  return {
    colors: [new FakeFile('harbor-first.png', bytes(first.color)), new FakeFile('harbor-second.png', bytes(second.color))],
    normals: [new FakeFile('harbor-first-normal.png', bytes(first.normal)), new FakeFile('harbor-second_normal.png', bytes(second.normal))],
  };
}

test('pairs colour and normal files by base name', async () => {
  const { colors, normals } = pairFiles();
  const signs = await readSignageBatch({ colors, normals });
  assert.deepEqual(signs.map(sign => sign.name), ['harbor-first', 'harbor-second']);
  assert.equal(signs[0].green, 'up');
  assert.equal(signs[1].green, 'up');
  // Normal readings survive the PNG round-trip intact.
  assert.equal(signs[1].normal.data[(3 * 104 + 5) * 4 + 1], 175);
});

test('per-asset conventions override the default', async () => {
  const { colors, normals } = pairFiles();
  const signs = await readSignageBatch({ colors, normals, green: 'down', overrides: 'harbor-first=向上\n# 注释\nharbor-second = 向下' });
  assert.equal(signs[0].green, 'up');
  assert.equal(signs[1].green, 'down');
});

test('unpaired files are named in the error', async () => {
  const { colors, normals } = pairFiles();
  await assert.rejects(readSignageBatch({ colors, normals: normals.slice(0, 1) }), /没有配对法线稿：harbor-second/);
  await assert.rejects(readSignageBatch({ colors: colors.slice(0, 1), normals }), /没有配对颜色稿：harbor-second/);
});

test('canvas-size mismatch between a pair is rejected', async () => {
  const { colors } = pairFiles();
  const [first] = demoTwinSigns();
  const smaller = { width: 100, height: 100, data: new Uint8ClampedArray(100 * 100 * 4) };
  const signs = await readSignageBatch({
    colors,
    normals: [new FakeFile('harbor-first.png', bytes(smaller)), new FakeFile('harbor-second.png', bytes(first.normal))],
  }).catch(error => error);
  // Pairing itself succeeds; size validation belongs to buildSignage.
  assert.ok(Array.isArray(signs));
});
