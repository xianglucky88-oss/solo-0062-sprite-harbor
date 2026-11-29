import { manifest } from '../core/manifest.js';
import { pageName } from '../core/page-name.js';
import { saveBlob } from './download.js';
export function exportManifest(result) {
  saveBlob(new Blob([JSON.stringify(manifest(result),null,2)],{type:'application/json'}),'sprites.json');
}
export function exportPage(canvas,page) {
  canvas.toBlob(blob=>{ if(blob) saveBlob(blob,pageName(page)); },'image/png');
}
