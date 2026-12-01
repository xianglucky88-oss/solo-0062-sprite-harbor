import { manifest } from '../core/manifest.js';
import { saveBlob } from './download.js';
import { buildIncremental, encodeFullPage } from '../core/incremental.js';

export function exportManifest(result) {
  saveBlob(new Blob([JSON.stringify(manifest(result),null,2)],{type:'application/json'}),'sprites.json');
}

// 普通下载：这次的完整产物页。
export async function exportFullPage(result,page) {
  const bytes=await encodeFullPage(result,page);
  saveBlob(new Blob([bytes],{type:'image/png'}),result.pageNames[page]);
}

// 增量下载：新版定位表 + 新增页 + 有变化的旧页，打成一个 ZIP。
export async function exportIncremental(result) {
  const bytes=await buildIncremental(result);
  saveBlob(new Blob([bytes],{type:'application/zip'}),'sprites-incremental.zip');
}
