import { manifest } from '../core/manifest.js';
import { colorManifest } from '../core/color-manifest.js';
import { pageName } from '../core/page-name.js';
import { encodePng } from '../core/png.js';
import { saveBlob } from './download.js';

export function exportManifest(result) {
  saveBlob(new Blob([JSON.stringify(manifest(result),null,2)],{type:'application/json'}),'sprites.json');
}

export function exportPage(canvas,page) {
  canvas.toBlob(blob=>{ if(blob) saveBlob(blob,pageName(page)); },'image/png');
}

export async function exportColorPage(page,index) {
  const bytes=await encodePng(page.image,page.colorSpace);
  saveBlob(new Blob([bytes],{type:'image/png'}),pageName(index));
}

export function exportColorManifest(result) {
  saveBlob(new Blob([JSON.stringify(colorManifest(result),null,2)],{type:'application/json'}),'sprites.json');
}
