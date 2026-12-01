// Builds a single normal page for every sign. Each sign contributes one
// rectangle per visible pixel: the alpha-trimmed source rectangle maps
// one-to-one onto an equal-size rectangle inside the page. Identical
// rectangles are shared, and a new rectangle may overlap existing ones when
// the overlapping source pixels carry exactly the same readings. That lets
// several signs reuse the same slice of normal data without losing a byte.

export class OrderBudgetError extends Error {
  constructor(message) {
    super(message);
    this.name = 'OrderBudgetError';
  }
}

function sameRect(a, b) {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

// The delivered page always speaks the up convention. A down-convention draft
// is stored with its green channel inverted, which yields the same direction;
// the draft is later checked against that inverted green reading.
function canonicalGreen(pair, green) {
  return pair.convention === 'down' ? 255 - green : green;
}

function sameReadings(a, b, rect) {
  for (let y = rect.y; y < rect.y + rect.h; y++) for (let x = rect.x; x < rect.x + rect.w; x++) {
    const index = (y * a.normal.width + x) * 4;
    if (a.normal.data[index] !== b.normal.data[index]
      || canonicalGreen(a, a.normal.data[index + 1]) !== canonicalGreen(b, b.normal.data[index + 1])
      || a.normal.data[index + 2] !== b.normal.data[index + 2]) return false;
  }
  return true;
}

// FNV-1a over the canonical RGB readings inside the trim rectangle, so signs
// share a slot only when their normal direction data is byte-identical.
function readingDigest(pair, rect) {
  let hash = 2166136261;
  const buffer = pair.normal.data;
  for (let y = rect.y; y < rect.y + rect.h; y++) for (let x = rect.x; x < rect.x + rect.w; x++) {
    const index = (y * pair.normal.width + x) * 4;
    hash = Math.imul(hash ^ buffer[index], 16777619);
    hash = Math.imul(hash ^ canonicalGreen(pair, buffer[index + 1]), 16777619);
    hash = Math.imul(hash ^ buffer[index + 2], 16777619);
  }
  return hash >>> 0;
}

export function buildNormalPage(pairs, size = 128) {
  const groups = [];
  for (const pair of pairs) {
    const bounds = pair.bounds;
    if (!bounds) continue;
    const digest = readingDigest(pair, bounds);
    let group = groups.find(item => sameRect(item.source, bounds)
      && item.digest === digest && sameReadings(item.entries[0], pair, bounds));
    if (!group) {
      group = { source: bounds, digest, entries: [] };
      groups.push(group);
    }
    group.entries.push(pair);
  }
  groups.sort((a, b) => b.source.w * b.source.h - a.source.w * a.source.h
    || a.source.y - b.source.y || a.source.x - b.source.x);

  const placements = [];
  const data = new Uint8ClampedArray(size * size * 4);
  for (const group of groups) {
    const slot = placeGroup(data, size, group);
    writeGroup(data, size, group, slot.x, slot.y);
    const source = { ...group.source };
    for (const pair of group.entries) {
      placements.push({ key: pair.key, page: { x: slot.x, y: slot.y }, source });
    }
  }
  return { width: size, height: size, data, locators: placements };
}

function placeGroup(data, size, group) {
  const { w, h } = group.source;
  if (w > size || h > size) {
    throw new OrderBudgetError(`单页法线预算内无法交付：${group.entries.map(entry => entry.key).join('、')} 的可见区 ${w}×${h} 超出 ${size}×${size} 法线页。`);
  }
  for (let y = 0; y + h <= size; y++) for (let x = 0; x + w <= size; x++) {
    if (canPlace(data, size, group, x, y)) return { x, y };
  }
  throw new OrderBudgetError(`单页法线预算内无法交付：${group.entries.map(entry => entry.key).join('、')} 无法放入 ${size}×${size} 法线页。`);
}

function canPlace(data, size, group, x, y) {
  const { w, h } = group.source;
  for (let row = 0; row < h; row++) for (let column = 0; column < w; column++) {
    const page = ((y + row) * size + (x + column)) * 4;
    if (data[page + 3] === 0) continue;
    // Overlap is allowed only when every covered sign agrees on the reading.
    for (const pair of group.entries) {
      const index = ((group.source.y + row) * pair.normal.width + group.source.x + column) * 4;
      if (data[page] !== pair.normal.data[index]
        || data[page + 1] !== canonicalGreen(pair, pair.normal.data[index + 1])
        || data[page + 2] !== pair.normal.data[index + 2]) return false;
    }
  }
  return true;
}

function writeGroup(data, size, group, x, y) {
  const { w, h } = group.source;
  const pair = group.entries[0];
  for (let row = 0; row < h; row++) for (let column = 0; column < w; column++) {
    const page = ((y + row) * size + (x + column)) * 4;
    const index = ((group.source.y + row) * pair.normal.width + group.source.x + column) * 4;
    data[page] = pair.normal.data[index];
    data[page + 1] = canonicalGreen(pair, pair.normal.data[index + 1]);
    data[page + 2] = pair.normal.data[index + 2];
    data[page + 3] = 255;
  }
}
