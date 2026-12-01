// 循环纹理离线取样。
// 整数坐标落在像素中心；负坐标按原图宽高循环；分数坐标对环绕后的四个原图像素双线性插值。
// 插值在预乘 alpha 空间进行，直接使用 PNG 通道读数；结果 alpha 非零再转回直通色，
// 量化后全透明的输出以透明黑（0,0,0,0）交付。
import { pageOf, wrapTaps } from './wrap.js';

// 量化到八位读数：整数取样时浮点误差不得把精确整像素带偏。
function round8(value) {
  return Math.round(value + 1e-9);
}

function clamp8(value) {
  return Math.max(0, Math.min(255, value));
}

export async function sampleTexture(store, key, x, y) {
  const entry = store.entry(key);
  const { w: width, h: height } = entry.source;
  const taps = wrapTaps(x, y, width, height);
  const grid = { cols: entry.grid.cols, rows: entry.grid.rows, pageSize: store.pageSize };
  const locations = taps.map(tap => pageOf(grid, tap.x, tap.y));
  const uniqueIndices = [...new Set(locations.map(located => located.index))];
  const loaded = await store.loadPages(key, uniqueIndices);
  const pages = new Map(uniqueIndices.map((index, i) => [index, loaded[i]]));

  let alphaSum = 0;
  const premultiplied = [0, 0, 0];
  for (let i = 0; i < taps.length; i++) {
    const tap = taps[i];
    const located = locations[i];
    const page = pages.get(located.index);
    const pixel = (located.y * store.pageSize + located.x) * 4;
    const r = page.data[pixel];
    const g = page.data[pixel + 1];
    const b = page.data[pixel + 2];
    const a = page.data[pixel + 3];
    alphaSum += a * tap.w;
    premultiplied[0] += r * a * tap.w;
    premultiplied[1] += g * a * tap.w;
    premultiplied[2] += b * a * tap.w;
  }

  const alpha = clamp8(round8(alphaSum));
  if (alpha === 0) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: clamp8(round8(premultiplied[0] / alpha)),
    g: clamp8(round8(premultiplied[1] / alpha)),
    b: clamp8(round8(premultiplied[2] / alpha)),
    a: alpha,
  };
}
