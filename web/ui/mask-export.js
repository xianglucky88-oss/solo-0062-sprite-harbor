import { maskManifest } from '../core/mask-manifest.js';
import { maskPageName } from '../core/mask-page-name.js';
import { paintMaskPage } from '../core/mask-paint.js';
import { saveBlob } from './download.js';
export function exportMaskManifest(result) {
  saveBlob(new Blob([JSON.stringify(maskManifest(result),null,2)],{type:'application/json'}),'masks.json');
}
export function exportMaskPage(result,page) {
  const image=paintMaskPage(result,page), canvas=document.createElement('canvas');
  canvas.width=image.width; canvas.height=image.height;
  canvas.getContext('2d').putImageData(new ImageData(image.data,image.width,image.height),0,0);
  canvas.toBlob(blob=>{ if(blob) saveBlob(blob,maskPageName(page)); },'image/png');
}
