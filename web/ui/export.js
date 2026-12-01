import { manifest } from '../core/manifest.js';
import { mipManifest } from '../core/mip-manifest.js';
import { pageName, mipPageName, mipManifestName } from '../core/page-name.js';
import { saveBlob } from './download.js';
export function exportManifest(result) {
  saveBlob(new Blob([JSON.stringify(manifest(result),null,2)],{type:'application/json'}),'sprites.json');
}
export function exportMipManifest(result,level,page) {
  saveBlob(new Blob([JSON.stringify(mipManifest(result,level,page),null,2)],{type:'application/json'}),mipManifestName(level,page));
}
export function exportPage(canvas,page) {
  canvas.toBlob(blob=>{ if(blob) saveBlob(blob,pageName(page)); },'image/png');
}
export function exportMipPage(canvas,level,page) {
  canvas.toBlob(blob=>{ if(blob) saveBlob(blob,mipPageName(level,page)); },'image/png');
}
