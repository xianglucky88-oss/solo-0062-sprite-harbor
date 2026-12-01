import { manifest } from '../core/manifest.js';
import { encodePng } from '../core/png-encode.js';
import { paintPage } from '../core/paint.js';
import { pageName } from '../core/page-name.js';
import { saveBlob } from './download.js';
export function exportManifest(result) {
  saveBlob(new Blob([JSON.stringify(manifest(result),null,2)],{type:'application/json'}),'sprites.json');
}
export async function exportPage(result,page) {
  const blob=await encodePng(paintPage(result,page));
  saveBlob(blob,pageName(page));
}
