import { signageManifest, normalPagePng } from '../core/signage.js';
import { saveBlob } from './download.js';

// Each button delivers one finished artefact. A budget miss happens at build
// time and is surfaced as an explicit message, never by degrading precision or
// adding a second normal page.
export function exportSignageManifest(product) {
  saveBlob(new Blob([JSON.stringify(signageManifest(product), null, 2)], { type: 'application/json' }), 'signage.json');
}

export function exportNormalPage(product) {
  saveBlob(new Blob([normalPagePng(product)], { type: 'image/png' }), product.normal.name);
}

export function exportColorPage(product, index) {
  const page = product.color.pages[index];
  if (!page) return;
  const canvas = document.createElement('canvas');
  canvas.width = page.width;
  canvas.height = page.height;
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(page.data), page.width, page.height), 0, 0);
  canvas.toBlob(blob => {
    if (blob) saveBlob(blob, page.name);
  }, 'image/png');
}
