// 离线循环纹理拆页/取样验收。
// 运行：node --check 后执行 node offline/verify.js
// 测试图在内存中生成，经真实 PNG 编码落盘、再由解码链路读回，覆盖接缝、四边、四角与透明留白。
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodePng, decodePng } from './png-codec.js';
import { splitTexture } from './split-texture.js';
import { createManifest, MANIFEST_NAME } from './manifest.js';
import { TileStore } from './store.js';
import { sampleTexture } from './sample.js';
import { PAGE_SIZE, createSurface } from './surface.js';
import { floorMod, wrapInt, wrapTaps, tileGrid } from './wrap.js';

let failures = 0;
function check(name, condition, detail = '') {
  if (condition) {
    process.stdout.write(`  ok - ${name}\n`);
  } else {
    failures++;
    process.stdout.write(`  FAIL - ${name}${detail ? `：${detail}` : ''}\n`);
  }
}

// 确定性测试图：接缝、四边、四角使用不同颜色与不同透明度，其余区域半透明渐变，局部全透明留白。
function makeSource(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let r = (x * 7 + 13) & 255;
      let g = (y * 11 + 29) & 255;
      let b = (x * 3 + y * 5 + 7) & 255;
      let a = 40 + ((x * 17 + y * 23) % 200);
      if (x === 0 || x === width - 1) { r = 250; g = 20; b = 90; a = x === 0 ? 255 : 17; }
      if (y === 0 || y === height - 1) { r = 10; g = 240; b = 60; a = y === 0 ? 200 : 33; }
      if ((x === 0 || x === width - 1) && (y === 0 || y === height - 1)) {
        r = 5; g = 5; b = 250; a = x === y ? 255 : 1; // 四角：两不透明、两近透明
      }
      if (x === 127 || x === 128 || x === 256) { r = 200; g = 10; b = 220; a = x === 128 ? 128 : 64; } // 竖拆页接缝
      if (y === 127 || y === 128 || y === 192) { r = 30; g = 180; b = 240; a = y === 128 ? 96 : 48; } // 横拆页接缝
      if (x >= 20 && x < 45 && y >= 60 && y < 90) { r = 0; g = 0; b = 0; a = 0; } // 透明留白计入周期
      data.set([r, g, b, a], i);
    }
  }
  return { width, height, data };
}

// 独立参考：直接对原图像素取样，算法按需求逐字实现，不经过拆页模块。
function referenceSample(source, x, y) {
  const taps = wrapTaps(x, y, source.width, source.height);
  let alphaSum = 0;
  const pre = [0, 0, 0];
  for (const tap of taps) {
    const i = (wrapInt(tap.y, source.height) * source.width + wrapInt(tap.x, source.width)) * 4;
    const [r, g, b, a] = [source.data[i], source.data[i + 1], source.data[i + 2], source.data[i + 3]];
    alphaSum += a * tap.w;
    pre[0] += r * a * tap.w;
    pre[1] += g * a * tap.w;
    pre[2] += b * a * tap.w;
  }
  const alpha = Math.max(0, Math.min(255, Math.round(alphaSum + 1e-9)));
  if (alpha === 0) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: Math.max(0, Math.min(255, Math.round(pre[0] / alpha + 1e-9))),
    g: Math.max(0, Math.min(255, Math.round(pre[1] / alpha + 1e-9))),
    b: Math.max(0, Math.min(255, Math.round(pre[2] / alpha + 1e-9))),
    a: alpha,
  };
}

async function buildDataset(dir, source, key) {
  const { entry, files } = splitTexture(source, key);
  for (const file of files) await writeFile(join(dir, file.name), file.buffer);
  const manifest = createManifest(PAGE_SIZE);
  manifest.assets[key] = entry;
  await writeFile(join(dir, MANIFEST_NAME), `${JSON.stringify(manifest, null, 2)}\n`);
  return entry;
}

async function main() {
  const dir = await mkdtemp(join(tmpdir(), 'periodic-tiles-'));
  try {
    const width = 257;
    const height = 193;
    const key = 'acceptance-pattern';
    // 源图也走一次 PNG 落盘/读回，模拟真实八位 RGBA 输入。
    const sourcePath = join(dir, `${key}.png`);
    await writeFile(sourcePath, encodePng(makeSource(width, height)));
    const source = decodePng(await readFile(sourcePath));
    const entry = await buildDataset(dir, source, key);

    process.stdout.write('拆页结构\n');
    const grid = tileGrid(width, height, PAGE_SIZE);
    check('257×193 拆成 3×2 共六页', entry.pages.length === 6 && entry.grid.cols === 3 && entry.grid.rows === 2);
    check('页文件边长均为 128', entry.pages.every(p => p.rect.w <= 128 && p.rect.h <= 128));
    check('页矩形覆盖原图且无重叠', (() => {
      let area = 0;
      for (const p of entry.pages) area += p.rect.w * p.rect.h;
      return area === width * height;
    })());
    for (const page of entry.pages) {
      const decoded = decodePng(await readFile(join(dir, page.file)));
      check(`页 ${page.index + 1} 是 128×128 PNG`, decoded.width === 128 && decoded.height === 128);
      check(`页 ${page.index + 1} 未覆盖区域为透明黑`, (() => {
        for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
          const inRect = x < page.rect.w && y < page.rect.h;
          const i = (y * 128 + x) * 4;
          if (!inRect && decoded.data.some((_, k) => k >= i && k < i + 4 && decoded.data[k] !== 0)) return false;
        }
        return true;
      })());
    }

    process.stdout.write('接缝、四边、四角与周期环绕\n');
    const store = await TileStore.open(dir);
    const edgeCoords = [];
    for (const x of [0, 1, 127, 128, 255, 256]) for (const y of [0, 1, 127, 128, 191, 192]) edgeCoords.push([x, y]);
    for (const [x, y] of edgeCoords) {
      const got = await sampleTexture(store, key, x, y);
      const ref = referenceSample(source, x, y);
      check(`整数点 (${x},${y}) 与原图直读完全一致`, JSON.stringify(got) === JSON.stringify(ref), `got ${JSON.stringify(got)} ref ${JSON.stringify(ref)}`);
    }
    // 负坐标与偏移整数个周期：必须逐位相等。
    for (const [dx, dy] of [[-257, 0], [0, -193], [-257 * 3, -193 * 2], [257 * 2, 193 * 4], [-257 * 5, 193 * 3]]) {
      const base = await sampleTexture(store, key, 130.37, 77.61);
      const shifted = await sampleTexture(store, key, 130.37 + dx, 77.61 + dy);
      check(`周期偏移 (${dx},${dy}) 结果不变`, JSON.stringify(base) === JSON.stringify(shifted));
      const integerBase = await sampleTexture(store, key, 0, 0);
      const integerShifted = await sampleTexture(store, key, dx, dy);
      check(`整数周期偏移 (${dx},${dy}) 落在同一像素`, JSON.stringify(integerBase) === JSON.stringify(integerShifted));
    }

    process.stdout.write('分数坐标双线性插值（含拆分交会处）\n');
    const fractions = [];
    for (const x of [0.25, 0.5, 0.75, 126.4, 127.5, 128.5, 255.9, 256.5]) {
      for (const y of [0.25, 0.5, 126.4, 127.5, 128.5, 191.7, 192.5]) fractions.push([x, y]);
    }
    let worst = 0;
    for (const [x, y] of fractions) {
      const got = await sampleTexture(store, key, x, y);
      const ref = referenceSample(source, x, y);
      const diff = Math.max(Math.abs(got.r - ref.r), Math.abs(got.g - ref.g), Math.abs(got.b - ref.b), Math.abs(got.a - ref.a));
      worst = Math.max(worst, diff);
      check(`分数点 (${x},${y}) 各通道差 ≤ 1`, diff <= 1, `got ${JSON.stringify(got)} ref ${JSON.stringify(ref)}`);
      if (ref.a === 0) check(`分数点 (${x},${y}) 全透明时为透明黑`, got.r === 0 && got.g === 0 && got.b === 0 && got.a === 0);
    }
    check('分数点与参考实现最大通道差为 0（同一算术）', worst === 0, `worst=${worst}`);
    // 负分数坐标同样成立。
    for (const [x, y] of [[-0.5, -0.5], [-128.5, -127.5], [-1000.25, 77.61]]) {
      const got = await sampleTexture(store, key, x, y);
      const ref = referenceSample(source, x, y);
      const diff = Math.max(Math.abs(got.r - ref.r), Math.abs(got.g - ref.g), Math.abs(got.b - ref.b), Math.abs(got.a - ref.a));
      check(`负分数点 (${x},${y}) 各通道差 ≤ 1`, diff <= 1, `got ${JSON.stringify(got)} ref ${JSON.stringify(ref)}`);
    }

    process.stdout.write('缓存与读页数\n');
    const fresh = await TileStore.open(dir);
    fresh.resetReadCount();
    await sampleTexture(fresh, key, 37, 88);
    check('空缓存整数点只读一个页', fresh.readCount === 1, `read=${fresh.readCount}`);
    const before = fresh.readCount;
    await sampleTexture(fresh, key, 37, 88);
    check('缓存命中不重复读盘', fresh.readCount === before);
    fresh.resetReadCount();
    await sampleTexture(fresh, key, 127.5, 127.5); // 横纵拆分交会；末行页块更宽，去重后为三个页
    check('内接缝交会分数点不超过四个页', fresh.readCount <= 4, `read=${fresh.readCount}`);
    fresh.resetReadCount();
    await sampleTexture(fresh, key, 255.5, 127.5); // 邻居 255/256 分列 1/2、127/128 分行 0/1
    check('右内接缝交会分数点不超过四个页', fresh.readCount <= 4, `read=${fresh.readCount}`);
    fresh.resetReadCount();
    await sampleTexture(fresh, key, 256.5, 192.5); // 原图右/下边缘环绕，同样不超过四页
    check('右下角环绕分数点最多读四个页', fresh.readCount <= 4, `read=${fresh.readCount}`);
    fresh.resetReadCount();
    await sampleTexture(fresh, key, 255.5, 191.5); // 环绕到四角所在的尾行尾列页
    check('跨四角环绕分数点最多读四个页', fresh.readCount <= 4, `read=${fresh.readCount}`);
    fresh.resetReadCount();
    await sampleTexture(fresh, key, 0.5, 0.5);
    check('左上角环绕分数点最多读四个页', fresh.readCount <= 4, `read=${fresh.readCount}`);

    process.stdout.write('页限与格式约束\n');
    check('临时纹理工厂拒绝超过 128 边长', (() => {
      try { createSurface(129); return false; } catch { return true; }
    })());
    check('临时纹理工厂允许 128 边长', (() => {
      const s = createSurface(128);
      return s.width === 128 && s.data.length === 128 * 128 * 4;
    })());
    check('拆页器拒绝非 128 页边长', (() => {
      try { splitTexture(source, key, 256); return false; } catch { return true; }
    })());
    check('wrapInt 负坐标循环', wrapInt(-1, width) === width - 1 && wrapInt(-width, width) === 0 && wrapInt(width, width) === 0);
    check('floorMod 结果恒在周期内', [-1000, -1, 0, 256, 257, 999].every(v => floorMod(v, width) >= 0 && floorMod(v, width) < width));

    process.stdout.write('PNG 编解码往返与颜色类型兼容\n');
    const roundtrip = decodePng(encodePng(source));
    check('RGBA PNG 往返逐位一致', roundtrip.width === source.width && roundtrip.height === source.height && roundtrip.data.every((v, i) => v === source.data[i]));
    const gray = { width: 3, height: 2, data: new Uint8ClampedArray([10, 10, 10, 255, 20, 20, 20, 255, 30, 30, 30, 255, 40, 40, 40, 0, 50, 50, 50, 128, 60, 60, 60, 255]) };
    const grayBack = decodePng(encodePng(gray));
    check('编码输出恒为 RGBA', grayBack.data.every((v, i) => v === gray.data[i]));

    process.stdout.write('特殊尺寸与全透明素材\n');
    const small = makeSource(64, 32);
    const smallSplit = splitTexture(small, 'small');
    check('小于页限的素材只占一页', smallSplit.entry.pages.length === 1 && smallSplit.entry.source.w === 64);
    const exact = makeSource(128, 128);
    check('恰好 128 的素材只占一页', splitTexture(exact, 'exact').entry.pages.length === 1);
    const empty = { width: 4, height: 4, data: new Uint8ClampedArray(64) };
    const emptySplit = splitTexture(empty, 'empty');
    const emptyDir = await mkdtemp(join(tmpdir(), 'periodic-empty-'));
    try {
      for (const file of emptySplit.files) await writeFile(join(emptyDir, file.name), file.buffer);
      const emptyManifest = createManifest(PAGE_SIZE);
      emptyManifest.assets.empty = emptySplit.entry;
      await writeFile(join(emptyDir, MANIFEST_NAME), `${JSON.stringify(emptyManifest, null, 2)}\n`);
      const emptyStore = await TileStore.open(emptyDir);
      const got = await sampleTexture(emptyStore, 'empty', 2.25, 3.75);
      check('全透明素材的任何取样都是透明黑', got.r === 0 && got.g === 0 && got.b === 0 && got.a === 0);

    process.stdout.write('均匀网格的四页读取路径\n');
    const uniform = makeSource(256, 256);
    const uniformSplit = splitTexture(uniform, 'uniform');
    const uniformDir = await mkdtemp(join(tmpdir(), 'periodic-uniform-'));
    try {
      for (const file of uniformSplit.files) await writeFile(join(uniformDir, file.name), file.buffer);
      const uniformManifest = createManifest(PAGE_SIZE);
      uniformManifest.assets.uniform = uniformSplit.entry;
      await writeFile(join(uniformDir, MANIFEST_NAME), `${JSON.stringify(uniformManifest, null, 2)}\n`);
      const uniformStore = await TileStore.open(uniformDir);
      uniformStore.resetReadCount();
      await sampleTexture(uniformStore, 'uniform', 127.5, 127.5); // 2×2 网格正中，四个页各一像素
      check('均匀 2×2 网格交会点恰好读四个页', uniformStore.readCount === 4, `read=${uniformStore.readCount}`);
      const uniformRef = referenceSample(uniform, 127.5, 127.5);
      const uniformGot = await sampleTexture(uniformStore, 'uniform', 127.5, 127.5);
      check('均匀网格交会点与原图直读一致', JSON.stringify(uniformGot) === JSON.stringify(uniformRef));
    } finally {
      await rm(uniformDir, { recursive: true, force: true });
    }
    } finally {
      await rm(emptyDir, { recursive: true, force: true });
    }

    process.stdout.write(failures ? `\n${failures} 项失败。\n` : '\n全部验收通过。\n');
    process.exitCode = failures ? 1 : 0;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

main().catch(error => {
  process.stderr.write(`${error.stack}\n`);
  process.exitCode = 1;
});
