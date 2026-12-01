// 纯离线碰撞查询：只依赖定位 JSON，不加载任何纹理或源 PNG。
//
// 定位 JSON 中每个精灵带 collision：
//   { threshold, width, height, runs: [[y, x0, x1], ...] }
// runs 是源 PNG 原画布坐标下、Alpha 达到阈值的像素的连续横向区间；
// 像素格 (x,y) 占据单位方格 [x,x+1)×[y,y+1)。
//
// 查询时两个精灵以整数左上角位置为起止点，在 t∈[0,1] 内各自匀速平移。
// 正面积重叠 ⟺ 两张精灵的碰撞矩形在 x 与 y 方向的重叠长度都为正，
// 因此每个矩形对的重叠时段是一个开区间；所有时段取并后输出。
// 只共边或共点（某一方向重叠长度为 0）不算重叠。

import { compare, ratio } from './rational.js';

const FRAME_START = [0n, 1n];
const FRAME_END = [1n, 1n];
const MAX_RECTANGLE_PAIRS = 20_000_000;

function readSprite(manifest, name) {
  if (!manifest || !Array.isArray(manifest.sprites)) throw new Error('定位 JSON 缺少 sprites 数组。');
  if (typeof name !== 'string' || !name) throw new Error('精灵名必须是非空字符串。');
  const sprite = manifest.sprites.find(item => item && item.key === name);
  if (!sprite) throw new Error(`定位 JSON 中没有精灵：${name}`);
  const mask = sprite.collision;
  if (!mask || !Array.isArray(mask.runs)) throw new Error(`${name} 缺少碰撞数据。`);
  const width = mask.width ?? sprite.source?.w, height = mask.height ?? sprite.source?.h;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new Error(`${name} 的碰撞数据尺寸无效。`);
  const runs = mask.runs.map(run => {
    if (!Array.isArray(run) || run.length !== 3 || !run.every(Number.isInteger)) throw new Error(`${name} 的碰撞区间格式无效。`);
    const [y, x0, x1] = run;
    if (y < 0 || y >= height || x0 < 0 || x1 < x0 || x1 >= width) throw new Error(`${name} 的碰撞区间超出源画布。`);
    return [y, x0, x1];
  });
  return { name, width, height, runs };
}

function readPoint(point, label) {
  if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isInteger)) throw new Error(`${label}必须是两个整数。`);
  return [BigInt(point[0]), BigInt(point[1])];
}

function readMotion(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('精灵运动参数必须是对象。');
  if (typeof spec.name !== 'string' || !spec.name) throw new Error('精灵名必须是非空字符串。');
  return { name: spec.name, from: readPoint(spec.from, `${spec.name} 的起点`), to: readPoint(spec.to, `${spec.name} 的终点`) };
}

// lower < pos + vel·t < upper 的开区间；vel 为 0 时返回整条实数轴或空集。
function solveAxis(pos, vel, lower, upper) {
  if (vel === 0n) return pos > lower && pos < upper ? { start: null, end: null } : null;
  const first = ratio(lower - pos, vel), second = ratio(upper - pos, vel);
  return compare(first, second) <= 0 ? { start: first, end: second } : { start: second, end: first };
}

function intersect(first, second) {
  let start = first.start;
  if (second.start != null && (start == null || compare(second.start, start) > 0)) start = second.start;
  let end = first.end;
  if (second.end != null && (end == null || compare(second.end, end) < 0)) end = second.end;
  if (start != null && end != null && compare(start, end) >= 0) return null;
  return { start, end };
}

// 将开区间限制到 t∈[0,1]，并记录端点是否属于本区间。
function clipToFrame({ start, end }) {
  if (start != null && compare(start, FRAME_END) >= 0) return null;
  if (end != null && compare(end, FRAME_START) <= 0) return null;
  const boundedStart = start == null ? FRAME_START : compare(start, FRAME_START) < 0 ? FRAME_START : start;
  const boundedEnd = end == null ? FRAME_END : compare(end, FRAME_END) > 0 ? FRAME_END : end;
  return {
    start: boundedStart, startClosed: start == null || compare(start, FRAME_START) < 0,
    end: boundedEnd, endClosed: end == null || compare(end, FRAME_END) > 0,
  };
}

// 合并同一时刻由不同矩形对产生的重叠时段。
// 共享端点两侧都不含端点时（例如框边时段与孔内实体格时段只相接）保持分离。
function mergeSegments(intervals) {
  const sorted = [...intervals].sort((a, b) => compare(a.start, b.start) || compare(a.end, b.end));
  const merged = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (!last) { merged.push({ ...interval }); continue; }
    const relation = compare(interval.start, last.end);
    const joinable = relation < 0 || (relation === 0 && last.endClosed && interval.startClosed);
    if (!joinable) { merged.push({ ...interval }); continue; }
    const endRelation = compare(interval.end, last.end);
    if (endRelation > 0) { last.end = interval.end; last.endClosed = interval.endClosed; }
    else if (endRelation === 0) last.endClosed = last.endClosed || interval.endClosed;
    if (compare(interval.start, last.start) === 0) last.startClosed = last.startClosed || interval.startClosed;
  }
  return merged;
}

function endpoint(moment, rectangles) {
  const [n, d] = moment;
  const overlaps = rectangles.some(rect => {
    const x = rect.posX * d + rect.velX * n, y = rect.posY * d + rect.velY * n;
    return x > rect.lowerX * d && x < rect.upperX * d && y > rect.lowerY * d && y < rect.upperY * d;
  });
  if (!Number.isSafeInteger(Number(n)) || !Number.isSafeInteger(Number(d))) throw new Error('碰撞查询的时间端点超出可表示范围。');
  return { numerator: Number(n), denominator: Number(d), overlaps };
}

export function collisionSegments(manifest, first, second) {
  const a = readSprite(manifest, first?.name), b = readSprite(manifest, second?.name);
  const aMotion = readMotion(first), bMotion = readMotion(second);
  const aVel = [aMotion.to[0] - aMotion.from[0], aMotion.to[1] - aMotion.from[1]];
  const bVel = [bMotion.to[0] - bMotion.from[0], bMotion.to[1] - bMotion.from[1]];
  const dxPos = bMotion.from[0] - aMotion.from[0], dyPos = bMotion.from[1] - aMotion.from[1];
  const dxVel = bVel[0] - aVel[0], dyVel = bVel[1] - aVel[1];

  const pairCount = a.runs.length * b.runs.length;
  if (pairCount > MAX_RECTANGLE_PAIRS) throw new Error(`两张精灵的碰撞区间过多（${pairCount} 对），无法在合理时间内求解。`);

  const intervals = [];
  const rectangles = [];
  for (const [ay, ax0, ax1] of a.runs) {
    for (const [by, bx0, bx1] of b.runs) {
      // A 的行/列 [ay,ay+1] 与 B 的 [by,by+1] 在相对位置下重叠长度为正：
      //   -1 < (B.y - A.y) + (vB.y - vA.y)·t < 1，横向同理。
      const lowerY = BigInt(ay - by - 1), upperY = BigInt(ay - by + 1);
      const lowerX = BigInt(ax0 - bx1 - 1), upperX = BigInt(ax1 - bx0 + 1);
      const ySolution = solveAxis(dyPos, dyVel, lowerY, upperY);
      if (!ySolution) continue;
      const xSolution = solveAxis(dxPos, dxVel, lowerX, upperX);
      if (!xSolution) continue;
      const common = intersect(xSolution, ySolution);
      if (!common) continue;
      const clipped = clipToFrame(common);
      if (!clipped) continue;
      intervals.push(clipped);
      rectangles.push({ posX: dxPos, velX: dxVel, lowerX, upperX, posY: dyPos, velY: dyVel, lowerY, upperY });
    }
  }
  if (!intervals.length) return [];

  return mergeSegments(intervals).map(({ start, end, startClosed, endClosed }) => ({
    start: endpoint(start, rectangles),
    end: endpoint(end, rectangles),
    startIncluded: startClosed,
    endIncluded: endClosed,
  }));
}

export function queryCollisions(manifest, aName, aFrom, aTo, bName, bFrom, bTo) {
  return collisionSegments(manifest, { name: aName, from: aFrom, to: aTo }, { name: bName, from: bFrom, to: bTo });
}
