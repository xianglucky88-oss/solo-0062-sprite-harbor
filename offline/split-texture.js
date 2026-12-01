// 把一张循环底纹拆成符合页限的固定尺寸 PNG。
// 不裁边、不复制接缝像素：原图透明留白计入周期，连续性由取样端环绕保证。
import { tileGrid } from './wrap.js';
import { createSurface, PAGE_SIZE } from './surface.js';
import { tileEntry } from './manifest.js';
import { encodePng } from './png-codec.js';

export function splitTexture(image, key, pageSize = PAGE_SIZE) {
  if (!Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width < 1 || image.height < 1) {
    throw new Error('循环底纹宽高必须为正整数。');
  }
  if (image.data.length !== image.width * image.height * 4) throw new Error('循环底纹必须是八位 RGBA。');
  if (pageSize !== PAGE_SIZE) throw new Error(`低清档页边长固定为 ${PAGE_SIZE} 像素。`);
  const grid = tileGrid(image.width, image.height, pageSize);
  const files = grid.pages.map(page => {
    const surface = createSurface(pageSize);
    for (let y = 0; y < page.rect.h; y++) {
      for (let x = 0; x < page.rect.w; x++) {
        const sx = page.rect.x + x;
        const sy = page.rect.y + y;
        const from = (sy * image.width + sx) * 4;
        const to = (y * pageSize + x) * 4;
        surface.data[to] = image.data[from];
        surface.data[to + 1] = image.data[from + 1];
        surface.data[to + 2] = image.data[from + 2];
        surface.data[to + 3] = image.data[from + 3];
      }
    }
    return { name: tileEntry(key, image, grid).pages[page.index].file, buffer: encodePng(surface) };
  });
  return { entry: tileEntry(key, image, grid), files };
}
