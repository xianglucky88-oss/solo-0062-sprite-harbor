import { saveBlob } from '../../ui/download.js';
import { recolorManifest } from '../core/recolor-manifest.js';
import { pageName } from '../../core/page-name.js';
import { encodeIndexedPng } from '../core/indexed-png-encode.js';
import { paintIndexPage } from '../core/recolor-paint.js';
export function exportRecolorManifest(result) {
  saveBlob(new Blob([JSON.stringify(recolorManifest(result),null,2)],{type:'application/json'}),'recolor-sprites.json');
}
export async function exportRecolorPage(result,page) {
  const image=paintIndexPage(result,page);
  const bytes=await encodeIndexedPng({width:result.size,height:result.size,indices:image.indices,palette:result.palette});
  saveBlob(new Blob([bytes],{type:'image/png'}),pageName(page));
}
