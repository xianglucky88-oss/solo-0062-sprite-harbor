// Normal readings use an artistic screen basis: +x right, +y up, +z out.
// A stored green channel means "up" for an up-convention asset and "down" for
// a down-convention asset. Normal artwork is never colour-managed: only the
// raw RGB bytes participate.

export const UP = 'up';
export const DOWN = 'down';

export function normalConvention(value) {
  if (value === UP || value === '向上' || value === '+y') return UP;
  if (value === DOWN || value === '向下' || value === '-y') return DOWN;
  throw new Error(`未知的法线绿色约定：${value}`);
}

// 0..255 channels map linearly to -1..1, then the vector is normalised.
// Down-convention artwork stores "down" in the green channel, so its vertical
// reading is the negation of the usual one.
export function normalFromBytes(red, green, blue, convention = UP) {
  const greenUp = normalConvention(convention) === UP;
  const x = red / 127.5 - 1;
  const y = greenUp ? green / 127.5 - 1 : 1 - green / 127.5;
  const z = blue / 127.5 - 1;
  const length = Math.hypot(x, y, z);
  if (length === 0) return { x: 0, y: 0, z: 1 };
  return { x: x / length, y: y / length, z: z / length };
}

export function unitLight(light) {
  const x = Number(light && light.x);
  const y = Number(light && light.y);
  const z = Number(light && light.z);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    throw new Error('灯向必须是数值。');
  }
  const length = Math.hypot(x, y, z);
  if (!(length > 0)) throw new Error('灯向不能为零向量。');
  return { x: x / length, y: y / length, z: z / length };
}

export function lambertFactor(normal, light) {
  const dot = normal.x * light.x + normal.y * light.y + normal.z * light.z;
  return 0.2 + 0.8 * Math.max(0, dot);
}

// Horizontal mirroring flips the normal's left/right component. The light
// direction stays in screen space and is therefore not mirrored.
export function mirrorNormal(normal) {
  return { x: -normal.x, y: normal.y, z: normal.z };
}
