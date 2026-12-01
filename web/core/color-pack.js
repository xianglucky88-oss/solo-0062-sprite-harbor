import { colorItems } from './color-items.js';
import { frameFor } from './frame.js';

// Fixed-capacity shelf packer.  It never rotates, never overlaps and never
// moves a sprite across pages after placement.  Sprites that only fit a P3
// page are restricted to P3 pages; every other sprite may use either kind.
function packFixed(items, colors, size, bleed, strategy) {
  const pages = colors.map(colorSpace => ({ colorSpace, shelves: [], used: 0, entries: [] }));
  for (const item of items) {
    let best = null;
    pages.forEach((page, pageIndex) => {
      if (item.needP3 && page.colorSpace !== 'p3') return;
      const penalty = item.colorSpace === page.colorSpace ? 0 : 1;
      for (const shelf of page.shelves) {
        if (shelf.used + item.w > size || item.h > shelf.height) continue;
        const option = { pageIndex, shelf, fresh: false, waste: shelf.height - item.h, penalty };
        if (!best || strategy(option, best) < 0) best = option;
      }
      if (page.used + item.h <= size) {
        const option = { pageIndex, shelf: null, fresh: true, waste: 0, penalty };
        if (!best || strategy(option, best) < 0) best = option;
      }
    });
    if (!best) return null;
    const page = pages[best.pageIndex];
    let shelf = best.shelf;
    if (!shelf) {
      shelf = { y: page.used, height: item.h, used: 0 };
      page.shelves.push(shelf);
      page.used += item.h;
    }
    const rect = { x: shelf.used, y: shelf.y, w: item.w, h: item.h };
    shelf.used += item.w;
    page.entries.push({ ...item, page: best.pageIndex, slot: rect, frame: frameFor(rect, bleed) });
  }
  return pages;
}

const orderings = [
  (a, b) => Number(b.needP3) - Number(a.needP3) || b.h - a.h || b.w - a.w || (a.key < b.key ? -1 : 1),
  (a, b) => Number(b.needP3) - Number(a.needP3) || b.w - a.w || b.h - a.h || (a.key < b.key ? -1 : 1),
  (a, b) => b.h - a.h || b.w - a.w || (a.key < b.key ? -1 : 1),
  (a, b) => b.w - a.w || b.h - a.h || (a.key < b.key ? -1 : 1),
  (a, b) => b.w * b.h - a.w * a.h || b.h - a.h || (a.key < b.key ? -1 : 1),
];

// Lower is better.  New shelves are a last resort; among equal fits, reuse a
// shelf of exactly the right height, then avoid opening extra P3 pages.
function tightest(a, b) {
  if (a.fresh !== b.fresh) return a.fresh ? 1 : -1;
  if (a.waste !== b.waste) return a.waste - b.waste;
  return 0;
}

const strategies = [
  (a, b) => tightest(a, b) || a.penalty - b.penalty || a.pageIndex - b.pageIndex,
  (a, b) => tightest(a, b) || (a.shelf === null) - (b.shelf === null) || a.penalty - b.penalty ||
    a.pageIndex - b.pageIndex,
];

// Deterministic pseudo-random generator: the same batch always produces the
// same pages, while shuffled restarts explore orderings the fixed heuristics
// miss.
function shuffle(list, seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const out = [...list];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(next() * (index + 1));
    [out[index], out[swap]] = [out[swap], out[index]];
  }
  return out;
}

function attempt(items, colors, size, bleed) {
  const orders = [
    ...orderings.map(order => [...items].sort(order)),
    ...orderings.map(order => [...items].sort(order).reverse()),
  ];
  for (const sorted of orders) {
    for (const strategy of strategies) {
      const pages = packFixed(sorted, colors, size, bleed, strategy);
      if (pages && pages.every(page => page.entries.length > 0)) return pages;
    }
  }
  for (let seed = 1; seed <= 200; seed += 1) {
    const sorted = shuffle(items, seed);
    for (const strategy of strategies) {
      const pages = packFixed(sorted, colors, size, bleed, strategy);
      if (pages && pages.every(page => page.entries.length > 0)) return pages;
    }
  }
  return null;
}

function arrangements(total, p3) {
  return [
    [...Array.from({ length: p3 }, () => 'p3'), ...Array.from({ length: total - p3 }, () => 'srgb')],
    [...Array.from({ length: total - p3 }, () => 'srgb'), ...Array.from({ length: p3 }, () => 'p3')],
  ];
}

// Colour-preserving packing under two independent ceilings supplied by the
// artist: total pages and Display P3 pages.  We search for the smallest total
// that works and, at that total, the fewest P3 pages, then report one clear
// message when the sprites cannot be held without changing their colours.
export function packColorPages(assets, { size, bleed, pages, maxP3 }) {
  const items = colorItems(assets, { size, bleed });
  if (!Number.isInteger(pages) || pages < 1) throw new Error('总页数上限必须是正整数。');
  if (!Number.isInteger(maxP3) || maxP3 < 0) throw new Error('Display P3 页数上限必须是非负整数。');
  const needP3 = items.filter(item => item.needP3).length;
  if (needP3 > 0 && maxP3 < 1) {
    throw new Error('有素材的颜色超出 sRGB 色域，但 Display P3 页数上限为 0，无法在不改变原色的前提下成包。');
  }
  for (let total = 1; total <= pages; total += 1) {
    for (let p3 = 0; p3 <= Math.min(maxP3, total); p3 += 1) {
      if (p3 === 0 && needP3 > 0) continue;
      for (const colors of arrangements(total, p3)) {
        const packed = attempt(items, colors, size, bleed);
        if (packed) {
          const entries = packed.flatMap(page => page.entries);
          return { size, bleed, pageLimit: pages, p3Limit: maxP3, pages: packed, entries };
        }
      }
    }
  }
  const details = needP3 > 0
    ? `其中 ${needP3} 张只能用 Display P3 页`
    : '所有素材都能进 sRGB 页';
  throw new Error(`在最多 ${pages} 页、其中最多 ${maxP3} 页 Display P3 的条件下无法成包（${details}）；不会输出超限或改变原色的文件。`);
}
