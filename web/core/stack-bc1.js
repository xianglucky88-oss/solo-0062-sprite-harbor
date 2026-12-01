import { clampCoordinate } from './clamp.js';

// A compressed page is laid out on the 4x4 block grid.  The bleed-inclusive
// rectangle starts on a block boundary and expands to whole blocks.  A block
// is reserved by exactly one sprite, so no neighbour can bleed into it.  The
// frame sits `bleed` pixels inside the slot, and every surrounding sample
// repeats the corresponding original edge.
export function stackBlocks(items, { size, bleed }) {
  const pages = [];
  const entries = [];
  for (const item of items) {
    const slotW = Math.ceil(item.w / 4) * 4, slotH = Math.ceil(item.h / 4) * 4;
    if (slotW > size || slotH > size) throw new Error(`${item.key} 的压缩矩形超出图集边长。`);
    let page = null, shelf = null;
    for (const candidate of pages) {
      shelf = candidate.shelves.find(row => row.used + slotW <= size && slotH <= row.height);
      if (shelf) { page = candidate; break; }
    }
    if (!page) {
      page = { shelves: [], used: 0 };
      pages.push(page);
      if (page.used + slotH > size) throw new Error(`${item.key} 的压缩矩形超出图集边长。`);
      shelf = { y: page.used, height: slotH, used: 0 };
      page.shelves.push(shelf);
      page.used += slotH;
    }
    const slot = { x: shelf.used, y: shelf.y, w: slotW, h: slotH };
    shelf.used += slotW;
    entries.push({
      ...item,
      page: pages.length - 1,
      slot,
      frame: { x: slot.x + bleed, y: slot.y + bleed, w: item.rect.w, h: item.rect.h },
    });
  }
  return { size, bleed, pages: pages.length, entries };
}

export function blockKey(bx, by) { return `${bx},${by}`; }

// Collect the 16 RGBA samples of one block of a sprite's slot.  `originX` and
// `originY` are the block's top-left pixel in page space (multiples of four).
// Samples left or above the frame clamp to the frame's edge, which is what
// gives the bleed its repeated original border.
export function blockPixels(entry, originX, originY) {
  const { frame, rect, image } = entry;
  const pixels = [];
  for (let py = 0; py < 4; py++)
    for (let px = 0; px < 4; px++) {
      const x = originX + px - frame.x, y = originY + py - frame.y;
      const sx = rect.x + clampCoordinate(x, rect.w), sy = rect.y + clampCoordinate(y, rect.h);
      const from = (sy * image.width + sx) * 4;
      pixels.push([image.data[from], image.data[from + 1], image.data[from + 2], image.data[from + 3]]);
    }
  return pixels;
}
