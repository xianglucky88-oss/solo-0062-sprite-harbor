#!/usr/bin/env node
// 离线碰撞查询入口：只读定位 JSON，不加载纹理或源 PNG。
//
//   node tools/collide.mjs <定位 JSON> <精灵 A> <A 起点 x> <A 起点 y> <A 终点 x> <A 终点 y> \
//                          <精灵 B> <B 起点 x> <B 起点 y> <B 终点 x> <B 终点 y>
//
// 输出 JSON 数组，每项是这一帧内的一段正面积重叠：
//   { start: {numerator, denominator, overlaps}, end: {numerator, denominator, overlaps}, startIncluded, endIncluded }
// 端点是最简分数，overlaps 标明端点本身是否属于重叠区间。

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { collisionSegments } from '../web/core/collision-query.js';

function usage() {
  return `用法：node tools/collide.mjs <定位 JSON> <精灵 A> <A 起点 x> <A 起点 y> <A 终点 x> <A 终点 y> <精灵 B> <B 起点 x> <B 起点 y> <B 终点 x> <B 终点 y>`;
}

function parseInteger(text, label) {
  if (!/^-?\d+$/.test(text ?? '')) throw new Error(`${label}“${text}”不是整数。`);
  return Number(text);
}

export function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) { console.log(usage()); return 0; }
  const [file, aName, ax0, ay0, ax1, ay1, bName, bx0, by0, bx1, by1] = argv;
  if (!file || bName == null) throw new Error(usage());
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  const first = { name: aName, from: [parseInteger(ax0, 'A 起点 x'), parseInteger(ay0, 'A 起点 y')], to: [parseInteger(ax1, 'A 终点 x'), parseInteger(ay1, 'A 终点 y')] };
  const second = { name: bName, from: [parseInteger(bx0, 'B 起点 x'), parseInteger(by0, 'B 起点 y')], to: [parseInteger(bx1, 'B 终点 x'), parseInteger(by1, 'B 终点 y')] };
  const segments = collisionSegments(manifest, first, second);
  console.log(JSON.stringify(segments));
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
