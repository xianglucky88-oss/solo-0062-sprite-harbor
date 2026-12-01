import { manifest } from '../core/manifest.js';
import { pageName } from '../core/page-name.js';
import { paintPage } from '../core/paint.js';
import { buildReceipt, receiptFileName } from '../core/receipt.js';
import { encodePng } from '../core/png-encode.js';
import { saveBlob } from './download.js';

export function manifestBlob(result) {
  return new Blob([JSON.stringify(manifest(result), null, 2)], { type: 'application/json' });
}

export async function pageBlob(result, page) {
  const surface = paintPage(result, page);
  return new Blob([await encodePng(surface)], { type: 'image/png' });
}

export function exportManifest(result) {
  saveBlob(manifestBlob(result), 'sprites.json');
}

export async function exportPage(result, page) {
  saveBlob(await pageBlob(result, page), pageName(page));
}

export async function exportReceipt(result) {
  const surfaces = [];
  for (let page = 0; page < result.pages; page++) surfaces.push(paintPage(result, page));
  const receipt = await buildReceipt(result, surfaces);
  saveBlob(new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' }), receiptFileName());
  return receipt;
}

// One-click hand-over: every page PNG, sprites.json and the matching receipt.
export async function exportDelivery(result) {
  for (let page = 0; page < result.pages; page++) saveBlob(await pageBlob(result, page), pageName(page));
  saveBlob(manifestBlob(result), 'sprites.json');
  await exportReceipt(result);
}

export { receiptFileName };
