import { validatePixels } from './validate-pixels.js';

export const defaultThreshold = 128;

export function validateThreshold(threshold) {
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 255) throw new Error('碰撞 Alpha 阈值必须是 0 到 255 之间的整数。');
  return threshold;
}

export function collisionRuns(image, threshold = defaultThreshold) {
  validatePixels(image);
  validateThreshold(threshold);
  const { width, height, data } = image;
  const runs = [];
  for (let y = 0; y < height; y++) {
    let start = -1;
    for (let x = 0; x <= width; x++) {
      const opaque = x < width && data[(y * width + x) * 4 + 3] >= threshold;
      if (opaque && start < 0) start = x;
      if (!opaque && start >= 0) { runs.push([y, start, x - 1]); start = -1; }
    }
  }
  return runs;
}

export function collisionMask(image, threshold = defaultThreshold) {
  return { threshold: validateThreshold(threshold), width: image.width, height: image.height, runs: collisionRuns(image, threshold) };
}

export function collisionCells(image, threshold = defaultThreshold) {
  return collisionRuns(image, threshold).flatMap(([y, from, to]) => {
    const cells = [];
    for (let x = from; x <= to; x++) cells.push([x, y]);
    return cells;
  });
}
