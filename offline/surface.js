// 运行时临时纹理：低清档页边长固定 128，任何临时拼版都不允许超过该边长。
export const PAGE_SIZE = 128;

export function createSurface(size = PAGE_SIZE) {
  if (!Number.isInteger(size) || size < 1 || size > PAGE_SIZE) {
    throw new Error(`临时纹理边长必须在 1 到 ${PAGE_SIZE} 像素之间。`);
  }
  return { width: size, height: size, data: new Uint8ClampedArray(size * size * 4) };
}
