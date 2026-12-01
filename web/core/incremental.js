import { manifest } from './manifest.js';
import { encodePng } from './png-encode.js';
import { buildZip } from './zip.js';

// 增量交付：新版定位表 + 新增页 + 解码后 RGBA 有变化的旧页。
// 完全无变化的旧页不纳入增量包。
export async function buildIncremental(result) {
  const files=[{name:'sprites.json',data:new TextEncoder().encode(JSON.stringify(manifest(result),null,2))}];
  const pageSet=new Set([...result.addedPages,...result.changedPages]);
  for(const page of [...pageSet].sort((a,b)=>a-b)) {
    files.push({name:result.pageNames[page],data:await encodePng(result.surfaces[page])});
  }
  return buildZip(files);
}

export async function encodeFullPage(result,page) {
  return encodePng(result.surfaces[page]);
}
