// 循环纹理的坐标环绕与拆页网格计算。
// 约定：整数坐标落在像素中心；任意坐标先按原图宽高循环，再取相邻四个像素。

export function floorMod(value, period) {
  const remainder = value % period;
  return remainder < 0 ? remainder + period : remainder;
}

// 整数坐标环绕：负坐标按原图宽高循环，结果落在 [0, period-1]。
export function wrapInt(value, period) {
  return floorMod(Math.round(value), period);
}

// 网格切分：period 按页边长 pageSize 切块，返回列数/行数与每块的原图区间。
export function tileGrid(width, height, pageSize) {
  const cols = Math.ceil(width / pageSize);
  const rows = Math.ceil(height / pageSize);
  const pages = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const sx = col * pageSize;
      const sy = row * pageSize;
      pages.push({
        index: row * cols + col,
        col,
        row,
        rect: { x: sx, y: sy, w: Math.min(pageSize, width - sx), h: Math.min(pageSize, height - sy) },
      });
    }
  }
  return { cols, rows, pages, pageSize };
}

// 环绕后的双线性取样点：四个整数邻居（像素中心）与各自权重。
// 周期外的坐标在这一步折回原图，透明留白同样参与周期。
export function wrapTaps(x, y, width, height) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const x0 = floorMod(ix, width);
  const y0 = floorMod(iy, height);
  const x1 = floorMod(ix + 1, width);
  const y1 = floorMod(iy + 1, height);
  return [
    { x: x0, y: y0, w: (1 - fx) * (1 - fy) },
    { x: x1, y: y0, w: fx * (1 - fy) },
    { x: x0, y: y1, w: (1 - fx) * fy },
    { x: x1, y: y1, w: fx * fy },
  ];
}

// 原图像素坐标落在哪一页，以及页内坐标（拆页与取样共用，保证接缝一致）。
export function pageOf(grid, x, y) {
  const col = Math.floor(x / grid.pageSize);
  const row = Math.floor(y / grid.pageSize);
  return {
    index: row * grid.cols + col,
    x: x - col * grid.pageSize,
    y: y - row * grid.pageSize,
  };
}
