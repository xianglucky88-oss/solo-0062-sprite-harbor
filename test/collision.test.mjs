import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collisionRuns, collisionMask } from '../web/core/collision.js';
import { pack } from '../web/core/pack.js';
import { manifest } from '../web/core/manifest.js';
import { collisionSegments, queryCollisions } from '../web/core/collision-query.js';

const ALPHA = 255;

function sprite(name, width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  const set = (x, y, alpha, rgb = [255, 255, 255]) => {
    const index = (y * width + x) * 4;
    data.set([...rgb, alpha], index);
  };
  paint(set);
  return { name, width, height, data };
}

// 验收用吊具：12×10，一像素框横跨第 3–8 列与第 2–7 行；
// 孔内第 4 行第 5 列 127、第 6 列 128，其余全透明。
function crane() {
  return sprite('吊具.png', 12, 10, set => {
    for (let x = 3; x <= 8; x++) { set(x, 2, ALPHA); set(x, 7, ALPHA); }
    for (let y = 2; y <= 7; y++) { set(3, y, ALPHA); set(8, y, ALPHA); }
    set(5, 4, 127); set(6, 4, 128);
  });
}

// 4×5 精灵，仅第 2 行第 1 列 Alpha 255。
function probe() {
  return sprite('探针.png', 4, 5, set => set(1, 2, ALPHA));
}

const SIZE = 128, BLEED = 0, THRESHOLD = 128;

function build(assets, { size = SIZE, bleed = BLEED, threshold = THRESHOLD } = {}) {
  return manifest(pack(assets, { size, bleed }, threshold));
}

const craneSprite = collisionRuns(crane(), 128);

// 浮点独立校验：逐点采样，确认解析解在采样点上的真假。
function bruteForce(manifestData, first, second, samples = 4000) {
  const hit = (t) => {
    const pos = (motion) => [
      motion.from[0] + (motion.to[0] - motion.from[0]) * t,
      motion.from[1] + (motion.to[1] - motion.from[1]) * t,
    ];
    const a = manifestData.sprites.find(item => item.key === first.name);
    const b = manifestData.sprites.find(item => item.key === second.name);
    const aPos = pos(first), bPos = pos(second);
    return a.collision.runs.some(([ay, ax0, ax1]) => b.collision.runs.some(([by, bx0, bx1]) => {
      const ax = ax0 + aPos[0], axEnd = ax1 + 1 + aPos[0], ayPos = ay + aPos[1], ayEnd = ay + 1 + aPos[1];
      const bx = bx0 + bPos[0], bxEnd = bx1 + 1 + bPos[0], byPos = by + bPos[1], byEnd = by + 1 + bPos[1];
      return Math.min(axEnd, bxEnd) - Math.max(ax, bx) > 0 && Math.min(ayEnd, byEnd) - Math.max(ayPos, byPos) > 0;
    }));
  };
  const flags = [];
  for (let index = 0; index <= samples; index++) flags.push(hit(index / samples));
  // 解析时段内的采样点必须为真，时段外的采样点必须为假。
  const segments = collisionSegments(manifestData, first, second);
  for (let index = 0; index <= samples; index++) {
    const t = index / samples;
    let inside = false;
    for (const segment of segments) {
      const value = segment.start.numerator / segment.start.denominator;
      const end = segment.end.numerator / segment.end.denominator;
      inside ||= t > value && t < end || (segment.startIncluded && t === value) || (segment.endIncluded && t === end);
    }
    // 采样点恰好落在端点上时跳过，浮点无法判定“开/闭”。
    const onEndpoint = segments.some(segment =>
      t === segment.start.numerator / segment.start.denominator || t === segment.end.numerator / segment.end.denominator);
    if (!onEndpoint) assert.equal(inside, flags[index], `t=${t} 采样与解析解不一致`);
  }
  return segments;
}

test('碰撞区按阈值取源 PNG 的 Alpha 像素，像素格用原画布坐标', () => {
  assert.deepEqual(collisionMask(crane(), 128).runs, [
    [2, 3, 8],
    [3, 3, 3], [3, 8, 8],
    [4, 3, 3], [4, 6, 6], [4, 8, 8],
    [5, 3, 3], [5, 8, 8],
    [6, 3, 3], [6, 8, 8],
    [7, 3, 8],
  ]);
  // 127 不计入，128 计入；阈值 129 时孔内实体格消失。
  assert.equal(collisionRuns(crane(), 129).some(([y, from, to]) => y === 4 && from <= 6 && 6 <= to), false);
  assert.deepEqual(collisionRuns(probe(), 128), [[2, 1, 1]]);
});

test('验收：单格从第 1 列到第 10 列，框边、孔内实体格与相邻时段分开保留', () => {
  const data = build([crane(), probe()]);
  const segments = collisionSegments(data, { name: '吊具', from: [0, 0], to: [0, 0] }, { name: '探针', from: [0, 2], to: [9, 2] });
  assert.deepEqual(segments.map(({ start, end, startIncluded, endIncluded }) => ({
    start: [start.numerator, start.denominator], end: [end.numerator, end.denominator],
    startIncluded, endIncluded, startOverlaps: start.overlaps, endOverlaps: end.overlaps,
  })), [
    { start: [1, 9], end: [1, 3], startIncluded: false, endIncluded: false, startOverlaps: false, endOverlaps: false },
    { start: [4, 9], end: [2, 3], startIncluded: false, endIncluded: false, startOverlaps: false, endOverlaps: false },
    { start: [2, 3], end: [8, 9], startIncluded: false, endIncluded: false, startOverlaps: false, endOverlaps: false },
  ]);
  bruteForce(data, { name: '吊具', from: [0, 0], to: [0, 0] }, { name: '探针', from: [0, 2], to: [9, 2] });
});

test('两个精灵同向同速移动、结束时恰好碰边：整帧不产生正面积重叠', () => {
  const data = build([crane(), probe()]);
  // 相对位移从 0 单调增到 1，终点时探针单格与左框边只共边；全程都只共边或分离。
  const segments = collisionSegments(data, { name: '吊具', from: [0, 0], to: [10, 0] }, { name: '探针', from: [0, 2], to: [11, 2] });
  assert.deepEqual(segments, []);
});

test('从已重叠位置开始一帧，起点端点本身也计入重叠', () => {
  const data = build([crane(), probe()]);
  // 探针单格从吊具左框边（完全重合）滑到框边结束处（只共边）。
  const segments = collisionSegments(data, { name: '吊具', from: [0, 0], to: [0, 0] }, { name: '探针', from: [2, 2], to: [1, 2] });
  assert.equal(segments.length, 1);
  assert.deepEqual(segments[0].start, { numerator: 0, denominator: 1, overlaps: true });
  assert.deepEqual(segments[0].end, { numerator: 1, denominator: 1, overlaps: false });
  assert.equal(segments[0].startIncluded, true);
  assert.equal(segments[0].endIncluded, false);
});

test('图集页大小或外扩变化不改变同一查询的时段', () => {
  const reference = collisionSegments(build([crane(), probe()]), { name: '吊具', from: [0, 0], to: [0, 0] }, { name: '探针', from: [0, 2], to: [9, 2] });
  for (const size of [128, 256, 512, 1024]) {
    for (let bleed = 0; bleed <= 8; bleed++) {
      const data = build([crane(), probe()], { size, bleed });
      const spriteA = data.sprites.find(item => item.key === '吊具');
      assert.deepEqual(spriteA.collision.runs, craneSprite, `size=${size} bleed=${bleed} 的碰撞区不应受外扩影响`);
      const segments = collisionSegments(data, { name: '吊具', from: [0, 0], to: [0, 0] }, { name: '探针', from: [0, 2], to: [9, 2] });
      assert.deepEqual(segments, reference, `size=${size} bleed=${bleed} 的时段应保持一致`);
    }
  }
});

test('查询只依赖定位 JSON：序列化往返后结果不变', () => {
  const data = build([crane(), probe()]);
  const text = JSON.stringify(data);
  const plain = queryCollisions(JSON.parse(text), '吊具', [0, 0], [0, 0], '探针', [0, 2], [9, 2]);
  assert.deepEqual(plain.map(segment => [segment.start.numerator, segment.start.denominator, segment.end.numerator, segment.end.denominator]),
    [[1, 9, 1, 3], [4, 9, 2, 3], [2, 3, 8, 9]]);
});
