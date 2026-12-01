import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pack } from '../web/core/pack.js';
import { manifest } from '../web/core/manifest.js';

function sprite(name, width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  const set = (x, y, alpha) => { const index = (y * width + x) * 4; data.set([255, 255, 255, alpha], index); };
  paint(set);
  return { name, width, height, data };
}

const crane = sprite('吊具.png', 12, 10, set => {
  for (let x = 3; x <= 8; x++) { set(x, 2, 255); set(x, 7, 255); }
  for (let y = 2; y <= 7; y++) { set(3, y, 255); set(8, y, 255); }
  set(5, 4, 127); set(6, 4, 128);
});
const probe = sprite('探针.png', 4, 5, set => set(1, 2, 255));

test('命令行入口只读定位 JSON，四组验收轨迹全部正确', () => {
  const directory = mkdtempSync(join(tmpdir(), 'collide-'));
  try {
    const file = join(directory, 'sprites.json');
    writeFileSync(file, JSON.stringify(manifest(pack([crane, probe], { size: 128, bleed: 5 }, 128))));
    const cli = resolve('tools/collide.mjs');
    const run = (...args) => JSON.parse(execFileSync('node', [cli, file, ...args], { encoding: 'utf8' }));

    assert.deepEqual(run('吊具', '0', '0', '0', '0', '探针', '0', '2', '9', '2').map(({ start, end }) => (
      [[start.numerator, start.denominator, start.overlaps], [end.numerator, end.denominator, end.overlaps]]
    )), [
      [[1, 9, false], [1, 3, false]],
      [[4, 9, false], [2, 3, false]],
      [[2, 3, false], [8, 9, false]],
    ]);

    assert.deepEqual(run('吊具', '0', '0', '10', '0', '探针', '0', '2', '11', '2'), []);
    assert.equal(run('吊具', '0', '0', '0', '0', '探针', '2', '2', '1', '2').length, 1);
    // 平移整帧不改变相对轨迹，时段必须一致。
    assert.deepEqual(run('吊具', '5', '-3', '5', '-3', '探针', '5', '-1', '14', '-1').map(({ start, end }) => (
      [[start.numerator, start.denominator], [end.numerator, end.denominator]]
    )), [[[1, 9], [1, 3]], [[4, 9], [2, 3]], [[2, 3], [8, 9]]]);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
