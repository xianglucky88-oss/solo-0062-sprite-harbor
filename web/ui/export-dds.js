import { ddsPageName } from '../core/dds-name.js';
import { saveBlob } from './download.js';

export function compressedManifest(result) {
  return {
    version: 1,
    format: 'DXT1',
    size: result.size,
    bleed: result.bleed,
    pages: Array.from({ length: result.pages.length }, (_, index) => ddsPageName(index)),
    sprites: result.entries.map(({ key, page, frame, rect, image, empty }) => ({
      key,
      page,
      frame,
      source: { w: image.width, h: image.height },
      trim: rect,
      empty,
    })),
  };
}

export function exportDdsManifest(result) {
  saveBlob(new Blob([JSON.stringify(compressedManifest(result), null, 2)], { type: 'application/json' }), 'sprites-dxt1.json');
}

export function exportDdsPage(result, page) {
  saveBlob(new Blob([result.pages[page].dds], { type: 'image/vnd-ms.dds' }), ddsPageName(page));
}
