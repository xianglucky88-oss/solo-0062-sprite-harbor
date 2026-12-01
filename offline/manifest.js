// 循环纹理拆页的定位清单。离线取样入口按素材名读取页文件与网格。
export const MANIFEST_NAME = 'tiles.json';
export const MANIFEST_VERSION = 1;

export function tileFileName(key, index, total) {
  const width = Math.max(2, String(total).length);
  return `${key}-tile-${String(index + 1).padStart(width, '0')}.png`;
}

export function createManifest(pageSize) {
  return { version: MANIFEST_VERSION, kind: 'periodic-tiles', pageSize, assets: {} };
}

// 单个素材的清单条目：页矩形给出原图区间，页内未覆盖区域为透明黑填充。
export function tileEntry(key, image, grid) {
  return {
    key,
    source: { w: image.width, h: image.height },
    grid: { cols: grid.cols, rows: grid.rows },
    pages: grid.pages.map(page => ({
      index: page.index,
      col: page.col,
      row: page.row,
      file: tileFileName(key, page.index, grid.pages.length),
      rect: page.rect,
    })),
  };
}
